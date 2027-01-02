import { Option } from "effect";

/** A page of the built site: the URL path a browser visits, and the name its screenshots are filed under. */
export interface Route {
  readonly path: string;
  readonly name: string;
}

/** Where `bun run build` writes the site, relative to the package root; what Cloudflare Pages serves. */
export const SITE_DIR = "dist";

/** Where Starlight reads the pages it builds, relative to the package root. */
export const CONTENT_DIR = "src/content/docs";

/** The site's home page, which Starlight's splash template builds without a sidebar. */
export const HOME_PATH = "/";

const INDEX_FILE = "index.html";
const CONTENT_FILE = /\.mdx?$/;

const nameOf = (segments: ReadonlyArray<string>): string => (segments.length === 0 ? "home" : segments.join("-"));

const folderPath = (folders: ReadonlyArray<string>): string => (folders.length === 0 ? HOME_PATH : `/${folders.join("/")}/`);

/** The route that serves one HTML file of the built site, given the file's path under `SITE_DIR` with "/" between folders. */
export const builtRoute = (file: string): Route => {
  if (file === INDEX_FILE || file.endsWith(`/${INDEX_FILE}`)) {
    const folders = file.split("/").slice(0, -1);
    return { path: folderPath(folders), name: nameOf(folders) };
  }
  return { path: `/${file}`, name: nameOf(file.replace(/\.html$/, "").split("/")) };
};

/** The HTML file under `SITE_DIR` that serves a route's path: the inverse of `builtRoute`. */
export const routeFile = (path: string): string => (path.endsWith("/") ? `${path.slice(1)}${INDEX_FILE}` : path.slice(1));

/** Every page of the built site, from the paths of the files under `SITE_DIR`, in path order. */
export const builtRoutes = (files: ReadonlyArray<string>): ReadonlyArray<Route> => {
  const routes = files.filter((file) => file.endsWith(".html")).map(builtRoute);
  return routes.sort((left, right) => left.path.localeCompare(right.path));
};

/** The route Starlight builds for one page of the content tree, given the page's path under `CONTENT_DIR`. */
export const contentRoute = (file: string): Route => {
  const segments = file.replace(CONTENT_FILE, "").toLowerCase().split("/");
  const folders = Option.contains(Option.fromUndefinedOr(segments[segments.length - 1]), "index") ? segments.slice(0, -1) : segments;
  return { path: folderPath(folders), name: nameOf(folders) };
};

/** The path a link of the built navigation points to, or none for a link that leaves the site. */
export const navigationPath = (link: { readonly href: string; readonly origin: string }): Option.Option<string> => {
  const url = new URL(link.href, link.origin);
  return url.origin === link.origin ? Option.some(url.pathname) : Option.none();
};

export interface SiteFiles {
  /** Every file under `SITE_DIR`, relative to it. */
  readonly builtFiles: ReadonlyArray<string>;
  /** Every file under `CONTENT_DIR`, relative to it. */
  readonly contentFiles: ReadonlyArray<string>;
  /** The paths the built sidebar, which Starlight renders from `astro.config.mjs`, links to. */
  readonly navigationPaths: ReadonlyArray<string>;
}

/**
 * What the built site is missing against the content tree and the navigation `astro.config.mjs` declares, one message per
 * problem, so a run reports every gap at once. Empty when every content page and navigation entry has a built page and
 * every content page but the home page is in the navigation.
 */
export const coverageFailures = (site: SiteFiles): ReadonlyArray<string> => {
  const routes = builtRoutes(site.builtFiles);
  const builtPaths = new Set(routes.map((route) => route.path));
  const navigation = new Set(site.navigationPaths);
  const pages = site.contentFiles.filter((file) => CONTENT_FILE.test(file)).map((file) => ({ file, route: contentRoute(file) }));
  const unbuiltPages = pages.filter(({ route }) => !builtPaths.has(route.path));
  const unbuiltLinks = [...navigation].filter((path) => !builtPaths.has(path));
  const unlistedPages = pages.filter(({ route }) => route.path !== HOME_PATH && !navigation.has(route.path));
  const names = routes.map((route) => route.name);
  const sharedNames = names.filter((name, index) => names.indexOf(name) !== index);
  return [
    ...(routes.length === 0 ? [`${SITE_DIR}/ holds no HTML page: build the site first`] : []),
    ...unbuiltPages.map(({ file, route }) => `Missing page: ${CONTENT_DIR}/${file} has no page in ${SITE_DIR}/ at ${route.path}`),
    ...unbuiltLinks.map((path) => `Missing page: the navigation in astro.config.mjs links to ${path}, which ${SITE_DIR}/ does not hold`),
    ...unlistedPages.map(({ file, route }) => `Missing navigation entry: ${CONTENT_DIR}/${file} (${route.path}) is in no sidebar entry of astro.config.mjs`),
    ...sharedNames.map((name) => `Two pages of ${SITE_DIR}/ share the screenshot name "${name}"`),
  ];
};

/** One link of a page's sidebar, as the browser resolved it, and whether Starlight marked it as the current page. */
export interface SidebarLink {
  readonly href: string;
  readonly current: boolean;
}

/** What a rendered page showed that tells whether it is the page its route should show. */
export interface RenderedPage {
  readonly path: string;
  readonly origin: string;
  /** The text of Starlight's page title heading, `h1#_top`. */
  readonly heading: string;
  readonly links: ReadonlyArray<SidebarLink>;
}

/**
 * Why a rendered page is not the page its route should show: its title heading is empty, or its sidebar marks another
 * page, or no page, as current although the navigation lists this one. Empty when it shows the expected page.
 */
export const pageProblems = (page: RenderedPage): ReadonlyArray<string> => {
  const pathOf = (link: SidebarLink) => Option.toArray(navigationPath({ href: link.href, origin: page.origin }));
  const listed = page.links.flatMap(pathOf);
  const current = page.links.filter((link) => link.current).flatMap(pathOf);
  const unmarked = listed.includes(page.path) && !current.includes(page.path);
  return [
    ...(page.heading.trim() === "" ? [`${page.path} shows no page title`] : []),
    ...current.filter((path) => path !== page.path).map((path) => `${page.path} marks ${path} as the current page in its sidebar`),
    ...(unmarked ? [`${page.path} is in the sidebar, but its sidebar does not mark it as the current page`] : []),
  ];
};
