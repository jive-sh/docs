# @jive-sh/docs

The Jive API reference, published at https://docs.jive.sh. An Astro Starlight site; each page is a markdown file under
`src/content/docs/`.

```sh
bun install
bun run dev     # http://localhost:4321
bun run build   # static site in dist/
```

It extends [jive-abstract-app-github-pages](https://github.com/jive-sh/jive-abstract-app-github-pages), whose
`jive:cicd:build` runs `bun run build` and adds the `CNAME` (`docs.jive.sh`) and `.nojekyll` files GitHub Pages reads,
and whose `jive:cicd:deploy` publishes `dist/` to the `gh-pages` branch and waits until GitHub Pages has built it. Its
settings are the `jive` block in `package.json`; `bun run dev:schema` keeps `package.schema.json` current so an editor
checks that block.

`.github/workflows/pipeline.yml` runs Jive's shared reusable pipeline (`contents: read`, `id-token: write`) on every
push and pull request. On `main`, `jive:cicd:deploy` exchanges its GitHub Actions OIDC token with the `jive-sh`
organization server through `/ci/connectors/discover`, `/ci/connectors/issue` (`static-site-host.site` `"publish"`),
and `/ci/connectors/call` (`sites.publication`), receives an ephemeral single-repository Ed25519 SSH deploy key
(10-minute TTL, scheduled automatic revocation), pushes `dist/` directly to `gh-pages`, and waits for GitHub Pages to
serve the commit with no repository deploy secrets.
