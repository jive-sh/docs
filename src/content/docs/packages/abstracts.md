---
title: Abstractions
description: What an abstraction owns, and what a package that extends one gets from it.
---

An **abstraction** (`jive-abstract-<kind>`) defines one kind of package. A package **extends** an abstraction by
pointing its six CI/CD hooks at the abstraction's CLI. From then on, the abstraction decides how the package builds,
tests and deploys. An abstraction is itself a package that extends another: every abstraction extends
`jive-abstract-abstraction`, which builds on `jive-abstract-library`. For example, `jive-abstract-app-expo`'s own build
hook runs `jive-abstraction cicd build`
([package.json](https://github.com/jive-sh/jive-abstract-app-expo/blob/b0b51fd9f8c48a4696eb763f8649a99767cbbf75/package.json#L27)).

## The abstractions

**Built.** Each abstraction is its own public repository and npm package, and `jive create <kind words…>` scaffolds a
new package of its kind from the abstraction's template (`jive create app cloudflare pages` resolves
`jive-abstract-app-cloudflare-pages`).

| Abstraction | What an extending package is | CLI |
| --- | --- | --- |
| [`jive-abstract-abstraction`](https://github.com/jive-sh/jive-abstract-abstraction) | An abstraction: its working sample package becomes the template `jive create` renders | `jive-abstraction` |
| [`jive-abstract-library`](https://github.com/jive-sh/jive-abstract-library) | An npm library or CLI | `jive-library` |
| [`jive-abstract-resource-provider`](https://github.com/jive-sh/jive-abstract-resource-provider) | A resource provider (`jive-resource-provider-<kind>`): resource types, ID formats, permissions and operations | `jive-resource-provider` |
| [`jive-abstract-connector`](https://github.com/jive-sh/jive-abstract-connector) | A connector (`jive-connector-<system>`) that implements resource providers for one outside system | `jive-connector` |
| [`jive-abstract-organization`](https://github.com/jive-sh/jive-abstract-organization) | An organization's Convex server and IaC ([Organizations & Teams](/organizations/)) | `jive-organization` |
| [`jive-abstract-agentic-workflow`](https://github.com/jive-sh/jive-abstract-agentic-workflow) | A workflow package (`jive-agentic-workflow-<name>`) ([Workflows](/workflows/)) | `jive-agentic-workflow` |
| [`jive-abstract-backend-convex`](https://github.com/jive-sh/jive-abstract-backend-convex) | A Convex backend, deployed per environment, with its matching client published | `jive-backend-convex` |
| [`jive-abstract-backend-cloudflare`](https://github.com/jive-sh/jive-abstract-backend-cloudflare) | A Cloudflare Workers and D1 backend, deployed with [Alchemy](https://alchemy.run) | `jive-backend-cloudflare` |
| [`jive-abstract-app-expo`](https://github.com/jive-sh/jive-abstract-app-expo) | An Expo app: web on EAS Hosting, Android and iOS through EAS Build and EAS Update | `jive-app-expo` |
| [`jive-abstract-app-cloudflare-pages`](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages) | A static site on Cloudflare Pages, with an isolated preview deploy for every pull request | `jive-app-cloudflare-pages` |
| [`jive-abstract-app-github-pages`](https://github.com/jive-sh/jive-abstract-app-github-pages) | A static site on GitHub Pages, published to the repository's `gh-pages` branch | `jive-app-github-pages` |

An abstraction owns four contracts with the packages that extend it.

## 1. The hooks

**Built.** The extending package's `package.json` names the abstraction's CLI in all six `jive:cicd:*` scripts:

```json
"jive:cicd:build": "jive-library cicd build"
```

What each hook must do is on [CI/CD hooks](/packages/cicd/).

## 2. The config it asks of an extending package

**Built.** Each abstraction defines the `jive` block of an extending package's `package.json` as an Effect Schema. It
publishes that schema as JSON Schema, so an editor completes and checks the block. Each abstraction defines a block under
`jive` named after its kind with that kind's own settings, while its `jive:cicd:build:plan` and `jive:cicd:deploy:plan`
hooks compute runners, secrets, and deploy targets at pipeline time. For `jive-abstract-library` that block is `library`
([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L205-L208)):

```json
"jive": {
  "library": { "daemons": ["jive-daemon"], "copy": ["README.md", "LICENSE"] }
}
```

- Every field is required. The schema is how an author finds out what can be configured, so an abstraction fills in
  the values when it scaffolds a package, never defaults them at run time.
- An abstraction builds its schema with `makeJivePackageJsonSchema`
  ([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L288-L294)),
  so the required `jive:cicd:*` hook list and shared manifest fields can't drift between abstractions.
- `files`, `exports` and `repository` are banned in a source `package.json`: the build generates them
  ([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L13)).
- `jive.library.copy` lists the files and folders, by path from the package root, that the build copies verbatim into
  the published package and adds to its `files` and `exports` (a file as `"./<path>"`, a folder as `"./<path>/*"`).
  A README or LICENSE ships only when `copy` lists it. Anything the build generates or manages (`package.json`,
  `package.schema.json`, `src`, `dist`, `bin`, `postinstall.cjs`, and every `node_modules` and `.git`) can't be
  listed, and neither can what an extending abstraction's build writes (`jive-abstract-abstraction`'s `template`). The
  generated schema offers exactly the package's other files and folders, and the build fails on an entry that is
  reserved or doesn't exist. Built in `jive-abstract-library` 0.16.0.
- `$schema` points at `./package.schema.json`. That file is gitignored: `jive-library dev`, the dev server,
  regenerates it on every change to `src/` or `package.json`.
- **Generic resource declarations and abstraction boundaries (Decided, 2026-12-26):** Repositories declare only the
  generic resources they deploy to or use in `package.json` (no connector names, no account IDs, and no CI manifest
  `selectors`). Package abstractions such as `jive-abstract-library` stay completely registry-independent, speaking only
  to `package-registry.package` through `@jive-sh/jive`, while the organization (`jive-abstract-organization`) wires
  declared resources to installed connectors/accounts (`<connector>.<id>`, falling back to the organization's default
  connector for that `<resource-provider>`) and runs cross-resource `setup` operations at organization deploy time.
  `jive-abstract-organization` itself owns only generic wiring between connectors, workflows, and repositories;
  provider-specific routes and workflow runtime modules currently shipped in it are legacy deviations being removed
  ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).

## 3. The folders under `src`

Each abstraction says what each folder under `src` means. Packages expose what they implement through these folders,
never through hand-written `exports`.

| Abstraction | Folder | Means | Status |
| --- | --- | --- | --- |
| `jive-abstract-library` | `src/index.ts` | The library's exports | Built |
| | `src/entrypoints/<command>.ts` | One command on the installer's PATH, named after the file | Built ([constants.ts](https://github.com/jive-sh/jive-abstract-library/blob/94e609ce9c2c34a4a7d9ab9f7193fe25708d771c/src/internal/common/constants.ts#L4-L5)) |
| | `src/daemons/<name>.ts` | A daemon started at login, which `jive.library.daemons` must list | Built |
| `jive-abstract-abstraction` | `src/template/` | A real, working sample package of the abstraction's kind, audited with it. `jive-abstraction cicd build` writes each file as `dist/base/template/<path>.ejs`, with each literal in `jive.abstract.replacements` replaced by the input `jive create` asks for, and fails the build, writing nothing, on a literal that appears nowhere | Built ([README](https://github.com/jive-sh/jive-abstract-abstraction/blob/a8c014f2d65b2003144df3c695fa0b81920d4bf0/README.md#L59-L74)) |
| `jive-abstract-backend-cloudflare` | `src/workers/<name>.ts` | One Cloudflare Worker per file, named in lowercase kebab-case (`*.test.ts`, `*.spec.ts`, `*.d.ts` and subfolders are ignored), exporting an Effect-native `Cloudflare.Worker` or a default fetch handler. `alchemy.run.ts`, at the package root, registers the discovered Workers through `defineCloudflareBackend` (or `createCloudflareStack` with `registerDiscoveredWorkers` when the stack also declares D1, R2 or KV resources), and `cicd deploy` runs `alchemy deploy` | Built ([README](https://github.com/jive-sh/jive-abstract-backend-cloudflare/blob/4ed80761b876d272a06c7d6398213934c6c75294/README.md#L7-L19)) |
| `jive-abstract-resource-provider` | `src/index.ts` | The `defineResourceProvider` definition for a `jive-resource-provider-<kind>` package (resource types, ID formats, permissions and operations) | Built |
| `jive-abstract-organization` | `src/index.ts` | Declarative organization IaC (`createOrganization`, connectors, workflows, resources, teams, repository and workflow grants, and `require2FA` rules); `jive-organization cicd build` compiles it into `dist/convex/` with zero hand-written Convex boilerplate | Built |
| `jive-abstract-connector` | `src/component/` | The Convex component: `convex.config.ts`, `schema.ts` and its functions. Since 0.35.0 a connector trusts its caller: the installing organization authorizes every call in its own code and passes `connection`, `organization` and the resource's immutable ID, so the connector keeps no grants. Its deprecated `grants` table stays only so live deployments can drain it with `connection.clearGrants` before a later release removes it | Built ([README](https://github.com/jive-sh/jive-abstract-connector/blob/0fbdbe620ce3c72050bc1a633242a5f92f51d57f/README.md#L499-L505)) |
| | A private Cloudflare Worker | The same connector definition compiled into a private Worker (`WorkerEntrypoint`, no public routes), with connection records and sealed credentials in D1 and KV instead of Convex component tables. Organization-local connectors that hold no credentials, such as `jive-connector-workpool-convex`, stay Convex components | Decided, not built ([jive-sh/jive-abstract-connector#30](https://github.com/jive-sh/jive-abstract-connector/issues/30)) |
| A resource provider (`jive-resource-provider-package-registry`) | `src/component/<resource type>.ts` | One module per resource type the provider defines, implemented by a connector | Built |
| | `src/connect/` | Browser extension page-flow automation was dropped for v1 and `jive-sh/extension` is marked for deletion ([jive-sh/jive-abstract-connector#3](https://github.com/jive-sh/jive-abstract-connector/issues/3), [jive-sh/extension#1](https://github.com/jive-sh/extension/issues/1)); v1 uses deep links + native OS Passkey Provider ([Connecting an account](/resources/connect/#organization-passkey-setup-v1)) | Dropped for v1 |

## 4. The shared tsconfig

**Built** in `jive-abstract-library` 0.16.0 (Alex, 2026-11-04: "abstract libraries should probably
come with a tsconfig that gets inhereted from"). `jive-abstract-library` publishes one strict `tsconfig.json` through
`jive.library.copy`, and every package built with it, an abstraction included, extends it in one line:

```json
{ "extends": "jive-abstract-library/tsconfig.json" }
```

- It turns on `strict` and these further checks: `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noUnusedLocals`, `noUnusedParameters`,
  `noPropertyAccessFromIndexSignature`, `noFallthroughCasesInSwitch` and `noUncheckedSideEffectImports`, with
  `allowUnreachableCode` and `allowUnusedLabels` off.
- Its `include` and `exclude` use `${configDir}`, so they name the extending package's own `src`, `dist` and
  `node_modules`. The build no longer writes either into a package's `tsconfig.json`.
- A package type-checks the `.ts` source its dependencies ship, since `skipLibCheck` skips only `.d.ts` files. So a
  package passes these checks only once every dependency that ships source passes them too.
- A path alias stays in the package's own `tsconfig.json`, beside the `extends`. Bun resolves an extended file's
  `paths` from that file's folder, so an alias in the shared file would point into `jive-abstract-library`:

```json
{ "extends": "jive-abstract-library/tsconfig.json", "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }
```
