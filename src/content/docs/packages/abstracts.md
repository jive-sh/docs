---
title: Abstracts
description: What an abstract owns, and what a package that extends one gets from it.
---

An **abstract** (`jive-abstract-<kind>`) defines one kind of package. A package **extends** an abstract by pointing
its six CI/CD hooks at the abstract's CLI. From then on, the abstract decides how the package builds, tests and
deploys. An abstract can extend another abstract: `jive-abstract-app-expo` extends `jive-abstract-library`.

An abstract owns four contracts with the packages that extend it.

## 1. The hooks

**Built.** The extending package's `package.json` names the abstract's CLI in all six `jive:cicd:*` scripts:

```json
"jive:cicd:build": "jive-library cicd build"
```

What each hook must do is on [CI/CD hooks](/packages/cicd/).

## 2. The config it asks of an extending package

**Built.** Each abstract defines the `jive` block of an extending package's `package.json` as an Effect Schema. It
publishes that schema as JSON Schema, so an editor completes and checks the block. Each abstract defines a block under
`jive` named after its kind with that kind's own settings, while its `jive:cicd:build:plan` and `jive:cicd:deploy:plan`
hooks compute runners, secrets, and deploy targets at pipeline time. For `jive-abstract-library` that block is `library`
([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L205-L208)):

```json
"jive": {
  "library": { "daemons": ["jive-daemon"], "copy": ["README.md", "LICENSE"] }
}
```

- Every field is required. The schema is how an author finds out what can be configured, so an abstract fills in
  the values when it scaffolds a package, never defaults them at run time.
- An abstract builds its schema with `makeJivePackageJsonSchema`
  ([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L288-L294)),
  so the required `jive:cicd:*` hook list and shared manifest fields can't drift between abstracts.
- `files`, `exports` and `repository` are banned in a source `package.json`: the build generates them
  ([manifest.ts](https://github.com/jive-sh/jive-abstract-library/blob/6952acc84acdc5e26fcb1a3e6d262292e70b0576/src/internal/public/manifest.ts#L13)).
- `jive.library.copy` lists the files and folders, by path from the package root, that the build copies verbatim into
  the published package and adds to its `files` and `exports` (a file as `"./<path>"`, a folder as `"./<path>/*"`).
  A README or LICENSE ships only when `copy` lists it. Anything the build generates or manages (`package.json`,
  `package.schema.json`, `src`, `dist`, `bin`, `postinstall.cjs`, and every `node_modules` and `.git`) can't be
  listed, and neither can what an extending abstract's build writes (`jive-abstract-abstraction`'s `template`). The
  generated schema offers exactly the package's other files and folders, and the build fails on an entry that is
  reserved or doesn't exist. Built in `jive-abstract-library` 0.16.0.
- `$schema` points at `./package.schema.json`. That file is gitignored: `jive-library dev`, the dev server,
  regenerates it on every change to `src/` or `package.json`.
- **Generic resource declarations and abstract boundaries (Decided, 2026-12-26):** Repositories declare only the
  generic resources they deploy to or use in `package.json` (no connector names, no account IDs, and no CI manifest
  `selectors`). Package abstracts such as `jive-abstract-library` stay completely registry-independent, speaking only
  to `package-registry.package` through `@jive-sh/jive`, while the organization (`jive-abstract-organization`) wires
  declared resources to installed connectors/accounts (`<connector>.<id>`, falling back to the organization's default
  connector for that `<resource-provider>`) and runs cross-resource `setup` operations at organization deploy time.
  `jive-abstract-organization` itself owns only generic wiring between connectors, workflows, and repositories;
  provider-specific routes and workflow runtime modules currently shipped in it are legacy deviations being removed
  ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).

## 3. The folders under `src`

Each abstract says what each folder under `src` means. Packages expose what they implement through these folders,
never through hand-written `exports`.

| Abstract | Folder | Means | Status |
| --- | --- | --- | --- |
| `jive-abstract-library` | `src/index.ts` | The library's exports | Built |
| | `src/entrypoints/<command>.ts` | One command on the installer's PATH, named after the file | Built ([constants.ts](https://github.com/jive-sh/jive-abstract-library/blob/94e609ce9c2c34a4a7d9ab9f7193fe25708d771c/src/internal/common/constants.ts#L4-L5)) |
| | `src/daemons/<name>.ts` | A daemon started at login, which `jive.library.daemons` must list | Built |
| `jive-abstract-resource-provider` | `src/index.ts` | The `defineResourceProvider` definition for a `jive-resource-provider-<kind>` package (resource types, ID formats, permissions and operations) | Built |
| `jive-abstract-organization` | `src/index.ts` | Declarative organization IaC (`createOrganization`, connectors, workflows, resources, teams, and `require2FA` rules); `jive-organization cicd build` compiles it into `dist/convex/` with zero hand-written Convex boilerplate | Built |
| `jive-abstract-connector` | `src/component/` | The Convex component: `convex.config.ts`, `schema.ts` and its functions | Built |
| A resource provider (`jive-resource-provider-package-registry`) | `src/component/<resource type>.ts` | One module per resource type the provider defines, implemented by a connector | Built |
| | `src/connect/` | Browser extension page-flow automation was dropped for v1 and `jive-sh/extension` is marked for deletion ([jive-sh/jive-abstract-connector#3](https://github.com/jive-sh/jive-abstract-connector/issues/3), [jive-sh/extension#1](https://github.com/jive-sh/extension/issues/1)); v1 uses deep links + native OS Passkey Provider ([Connecting an account](/resources/connect/#organization-passkey-setup-v1)) | Dropped for v1 |

## 4. The shared tsconfig

**Built** in `jive-abstract-library` 0.16.0 (Alex, 2026-11-04: "abstract libraries should probably
come with a tsconfig that gets inhereted from"). `jive-abstract-library` publishes one strict `tsconfig.json` through
`jive.library.copy`, and every package built with it, an abstract included, extends it in one line:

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
