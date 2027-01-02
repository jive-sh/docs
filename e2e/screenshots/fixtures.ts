import { builtRoutes, type Route } from "./site";

/** The 18 HTML files `astro build` writes at jive-sh/docs 1562d44, the commit jive-sh/docs#27 was filed against. */
export const BUILT_PAGES: ReadonlyArray<string> = [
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
];

/** The routes those files serve, for tests of the capture plan and what follows from it. */
export const ROUTES: ReadonlyArray<Route> = builtRoutes(BUILT_PAGES);
