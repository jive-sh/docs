import { describe, expect, test } from "bun:test";
import { Option } from "effect";
import { builtRoute, builtRoutes, contentRoute, coverageFailures, navigationPath, pageProblems, routeFile } from "./site";

const ORIGIN = "http://127.0.0.1:4321";

/** The pages `src/content/docs/` holds at 79ed788, the commit jive-sh/docs#25 was filed against. */
const CONTENT_FILES = [
  "cli.md",
  "index.mdx",
  "introduction.md",
  "organizations.md",
  "packages/abstracts.md",
  "packages/cicd.md",
  "packages/index-api.md",
  "packages/names.md",
  "reference.md",
  "resources/connect.md",
  "resources/credentials.md",
  "resources/providers.md",
  "resources/provision.md",
  "resources/webhooks.md",
  "server/functions.md",
  "server/sessions.md",
  "workflows.md",
];

/** The 18 HTML files `astro build` wrote at that commit, beside some of the other files it writes. */
const BUILT_FILES = [
  "404.html",
  "cli/index.html",
  "index.html",
  "introduction/index.html",
  "organizations/index.html",
  "packages/abstracts/index.html",
  "packages/cicd/index.html",
  "packages/index-api/index.html",
  "packages/names/index.html",
  "reference/index.html",
  "resources/connect/index.html",
  "resources/credentials/index.html",
  "resources/providers/index.html",
  "resources/provision/index.html",
  "resources/webhooks/index.html",
  "server/functions/index.html",
  "server/sessions/index.html",
  "workflows/index.html",
  "favicon.svg",
  "pagefind/pagefind.js",
  "sitemap-index.xml",
];

/** The pages the sidebar of astro.config.mjs lists at that commit. */
const NAVIGATION_PATHS = [
  "/introduction/",
  "/organizations/",
  "/reference/",
  "/packages/names/",
  "/packages/index-api/",
  "/packages/abstracts/",
  "/packages/cicd/",
  "/resources/providers/",
  "/resources/connect/",
  "/resources/webhooks/",
  "/resources/provision/",
  "/resources/credentials/",
  "/server/sessions/",
  "/server/functions/",
  "/workflows/",
  "/cli/",
];

describe("builtRoute", () => {
  test.each([
    { file: "index.html", path: "/", name: "home" },
    { file: "introduction/index.html", path: "/introduction/", name: "introduction" },
    { file: "packages/cicd/index.html", path: "/packages/cicd/", name: "packages-cicd" },
    { file: "404.html", path: "/404.html", name: "404" },
    { file: "guides/setup.html", path: "/guides/setup.html", name: "guides-setup" },
  ])("serves $file at $path", ({ file, path, name }) => {
    expect(builtRoute(file)).toEqual({ path, name });
  });

  test("is served from the file routeFile names, for every HTML file of the build", () => {
    const pages = BUILT_FILES.filter((file) => file.endsWith(".html"));
    const mapped = builtRoutes(pages).map((route) => routeFile(route.path));
    expect(mapped.sort()).toEqual([...pages].sort());
    expect(routeFile("/guides/setup.html")).toBe("guides/setup.html");
  });

  test("lists only the HTML files of the build, in path order", () => {
    const paths = builtRoutes(BUILT_FILES).map((route) => route.path);
    expect(paths).toHaveLength(18);
    expect(paths.slice(0, 3)).toEqual(["/", "/404.html", "/cli/"]);
  });
});

describe("contentRoute", () => {
  test.each([
    { file: "index.mdx", path: "/", name: "home" },
    { file: "introduction.md", path: "/introduction/", name: "introduction" },
    { file: "packages/index-api.md", path: "/packages/index-api/", name: "packages-index-api" },
    { file: "packages/index.md", path: "/packages/", name: "packages" },
    { file: "Server/Sessions.md", path: "/server/sessions/", name: "server-sessions" },
  ])("builds $file at $path", ({ file, path, name }) => {
    expect(contentRoute(file)).toEqual({ path, name });
  });
});

describe("navigationPath", () => {
  test("is the path of a link on the site, without its fragment", () => {
    expect(navigationPath({ href: `${ORIGIN}/cli/#install`, origin: ORIGIN })).toEqual(Option.some("/cli/"));
  });

  test("is none for a link that leaves the site", () => {
    expect(navigationPath({ href: "https://github.com/jive-sh", origin: ORIGIN })).toEqual(Option.none());
  });
});

describe("coverageFailures", () => {
  test("finds nothing missing in the docs as jive-sh/docs#25 found them", () => {
    expect(coverageFailures({ builtFiles: BUILT_FILES, contentFiles: CONTENT_FILES, navigationPaths: NAVIGATION_PATHS })).toEqual([]);
  });

  test("reports a content page the build has no page for", () => {
    const builtFiles = BUILT_FILES.filter((file) => file !== "cli/index.html");
    expect(coverageFailures({ builtFiles, contentFiles: CONTENT_FILES, navigationPaths: NAVIGATION_PATHS })).toEqual([
      "Missing page: src/content/docs/cli.md has no page in dist/ at /cli/",
      "Missing page: the navigation in astro.config.mjs links to /cli/, which dist/ does not hold",
    ]);
  });

  test("reports a content page no sidebar entry lists", () => {
    const navigationPaths = NAVIGATION_PATHS.filter((path) => path !== "/workflows/");
    expect(coverageFailures({ builtFiles: BUILT_FILES, contentFiles: CONTENT_FILES, navigationPaths })).toEqual([
      "Missing navigation entry: src/content/docs/workflows.md (/workflows/) is in no sidebar entry of astro.config.mjs",
    ]);
  });

  test("reports pages that would file their screenshots under one name", () => {
    const builtFiles = [...BUILT_FILES, "packages-cicd.html"];
    expect(coverageFailures({ builtFiles, contentFiles: CONTENT_FILES, navigationPaths: NAVIGATION_PATHS })).toEqual([
      'Two pages of dist/ share the screenshot name "packages-cicd"',
    ]);
  });

  test("reports a build with no page", () => {
    expect(coverageFailures({ builtFiles: [], contentFiles: [], navigationPaths: [] })).toEqual(["dist/ holds no HTML page: build the site first"]);
  });
});

describe("pageProblems", () => {
  const links = [
    { href: `${ORIGIN}/introduction/`, current: true },
    { href: `${ORIGIN}/cli/`, current: false },
  ];

  test("finds none on a page that shows its title and is current in its sidebar", () => {
    expect(pageProblems({ path: "/introduction/", origin: ORIGIN, heading: "Introduction", links })).toEqual([]);
  });

  test("finds none on a page with no sidebar", () => {
    expect(pageProblems({ path: "/", origin: ORIGIN, heading: "The agent that gets you off agents", links: [] })).toEqual([]);
  });

  test("reports an empty title and another page marked as current", () => {
    expect(pageProblems({ path: "/cli/", origin: ORIGIN, heading: " ", links })).toEqual([
      "/cli/ shows no page title",
      "/cli/ marks /introduction/ as the current page in its sidebar",
      "/cli/ is in the sidebar, but its sidebar does not mark it as the current page",
    ]);
  });
});
