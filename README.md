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
and whose `jive:cicd:deploy` publishes `dist/` to the `gh-pages` branch and waits until GitHub Pages serves it. Its
settings are the `jive` block in `package.json`; `bun run dev:schema` keeps `package.schema.json` current so an editor
checks that block.

`.github/workflows/pipeline.yml` runs Jive's shared reusable pipeline (`contents: read`, `id-token: write`) on every
push and pull request. On `main`, `jive:cicd:deploy` publishes through the `jive-sh` organization's static site host,
running `jive org jive-sh on static-site-host.site <action>` for `publishedFiles`, `stageFiles`, `publish` and
`publication`. The organization's GitHub connector writes the files to `gh-pages` itself, so the repository keeps no
deploy secret and the job holds no GitHub credential
([Static site publishing](https://docs.jive.sh/resources/providers/#static-site-publishing-github-pages)).
