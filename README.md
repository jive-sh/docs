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

The organization's Cloudflare connector (`jive-connector-cloudflare`) holds the Cloudflare credentials sealed in the
organization's Convex server, so the repository keeps no deploy secret and the CI job holds no Cloudflare credential.
