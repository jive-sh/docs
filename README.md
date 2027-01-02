# @jive-sh/docs

The Jive API reference, published at https://docs.jive.sh. An Astro Starlight site; each page is a markdown file under
`src/content/docs/`.

```sh
bun install
bun run dev     # http://localhost:4321
bun run build   # static site in dist/
```

It extends [jive-abstract-app-cloudflare-pages](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages), whose
`jive:cicd:build` runs `bun run build` and refreshes `package.schema.json`, and whose `jive:cicd:deploy` publishes
`dist/` to Cloudflare Pages through the `jive-sh` organization's `static-site-host.site` resource and waits until
Cloudflare Pages serves it. Its settings are the `jive` block in `package.json`; `bun run dev:schema` keeps
`package.schema.json` current so an editor checks that block.

`.github/workflows/pipeline.yml` runs Jive's shared reusable pipeline (`contents: read`, `id-token: write`) on every
push and pull request:

- On pull requests (`previews: true`), `jive:cicd:deploy` publishes an isolated `Preview` deployment at
  `https://pr-<id>.jive-sh-docs.pages.dev/` using `stagePreviewFiles`, `publishPreview`, and `previewPublication`
  (requiring only the `preview` permission, never touching production).
- On `main`, `jive:cicd:deploy` publishes `Production` to `https://docs.jive.sh/` using `publishedFiles`, `stageFiles`,
  `publish`, and `publication`.

During `Assemble & Plan Deploy` (before any preview or production deploy runs), `jive:cicd:upload-artifacts` runs
`bun run screenshots` (`e2e/screenshots/run.ts`) for the [Figma visual spec](https://www.figma.com/design/D24xUV299q5AvWwx5BjnbG).
It serves `dist/` locally and, with Playwright's Chromium, captures every HTML page of the build at a phone's width
(390×844 at 2×) and a desktop's (1440×900). On `/introduction/` it also captures the search dialog with results and with
none, and the light theme picked from the theme picker. On the phone it adds the open menu and the open table of
contents. Each example of the home page's workflow showcase is captured as well. The capture fails, gating deployment,
if a page of `src/content/docs/` or a sidebar entry of `astro.config.mjs` has no built page, if a content page is in no
sidebar entry, if a picture is missing, does not open as a PNG of the expected size, or shows the wrong content, or if
a page's Markdown table, or a cell of one, is wider than the content column or cuts off what it holds, or has a body
cell without the `data-label` a phone's card shows as its column's header (`e2e/screenshots/tables.ts`). The
pictures and `manifest.json` are written to `docs-screenshots/` (never into `dist/`, so Cloudflare Pages never serves
them) and uploaded with the run's `build-output` artifact. The manifest gives each route, state and viewport its file,
with the package version, the full commit SHA and the CI run.

The organization's Cloudflare connector (`jive-connector-cloudflare`) holds the Cloudflare credentials sealed in the
organization's Convex server, so the repository keeps no deploy secret and the CI job holds no Cloudflare credential.
