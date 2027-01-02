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
([library schema](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/public/manifest.ts#L156-L173)).

```json
{
  "jive": { "library": { "copy": ["README.md", "LICENSE"] } }
}
```

- Every field is required. The schema is how an author finds out what can be configured, so an abstraction fills in
  the values when it scaffolds a package, never defaults them at run time.
- `jive.library.daemons` is no longer a setting: since 0.41.0 the build finds daemons in `src/daemons/` by itself, and
  the audit refuses a package that still lists them
  ([Moving to 0.41.0](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/README.md#L56-L63)).
  Delete the key from a package made from an older template.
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

Each abstraction defines the files it reads and the output it builds, including any generated package exports.
Where only the output path is fixed, the table shows the starter package's source layout as an example.

| Abstraction | Folder | Means | Status |
| --- | --- | --- | --- |
| `jive-abstract-library` | `src/index.ts` | The library's optional entry point. The build exports it at the package root. | Built ([entry point](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/modules/builder/impl.ts#L36-L50), [package exports](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/modules/builder/impl.ts#L621-L630)) |
| | `src/entrypoints/<command>.ts` | One command on the installer's PATH, named after the file | Built ([constants.ts](https://github.com/jive-sh/jive-abstract-library/blob/94e609ce9c2c34a4a7d9ab9f7193fe25708d771c/src/internal/common/constants.ts#L4-L5)) |
| | `src/daemons/<name>.ts` | The build discovers `.ts` files directly in this folder, excluding `.test.ts` files. It writes their names to `jive.daemons` in the generated package. Normal installs register them at login on supported systems. CI and repair-only installs skip registration. | Built ([discovery](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/public/daemons.ts#L15-L26), [generated manifest](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/modules/builder/impl.ts#L639-L646), [registration](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/common/postinstall.cjs#L884-L926)) |
| `jive-abstract-abstraction` | `src/template/` | A real, working sample package of the abstraction's kind, audited with it. `jive-abstraction cicd build` writes each file as `dist/base/template/<path>.ejs`, with each literal in `jive.abstract.replacements` replaced by the input `jive create` asks for, and fails the build, writing nothing, on a literal that appears nowhere | Built ([README](https://github.com/jive-sh/jive-abstract-abstraction/blob/a8c014f2d65b2003144df3c695fa0b81920d4bf0/README.md#L59-L74)) |
| `jive-abstract-backend-cloudflare` | `src/workers/<name>.ts` | One Cloudflare Worker per file, named in lowercase kebab-case (`*.test.ts`, `*.spec.ts`, `*.d.ts` and subfolders are ignored), exporting an Effect-native `Cloudflare.Worker` or a default fetch handler. `alchemy.run.ts`, at the package root, registers the discovered Workers through `defineCloudflareBackend` (or `createCloudflareStack` with `registerDiscoveredWorkers` when the stack also declares D1, R2 or KV resources), and `cicd deploy` runs `alchemy deploy` | Built ([README](https://github.com/jive-sh/jive-abstract-backend-cloudflare/blob/4ed80761b876d272a06c7d6398213934c6c75294/README.md#L7-L19)) |
| `jive-abstract-backend-convex` | `convex/`, `convex/_generated/` | The build type-checks the functions in `convex/`. Deploy pushes them to the environment's Convex deployment and uses the generated API and data model to assemble the matching client package. | Built ([functions](https://github.com/jive-sh/jive-abstract-backend-convex/blob/1ffb047ef9b25652d4f059f68c147d1df54f4b0d/src/internal/modules/convex-cli/impl.ts#L31-L42), [client files](https://github.com/jive-sh/jive-abstract-backend-convex/blob/1ffb047ef9b25652d4f059f68c147d1df54f4b0d/src/internal/modules/client-package/impl.ts#L130-L145), [deployment](https://github.com/jive-sh/jive-abstract-backend-convex/blob/1ffb047ef9b25652d4f059f68c147d1df54f4b0d/src/internal/modules/backend/impl.ts#L59-L77)) |
| `jive-abstract-app-expo` | `index.ts`, `src/App.tsx` in the starter app | The starter registers `App` as the root component. When targeting the web, the build exports a separate bundle for each environment under `dist/web/`. | Built ([starter](https://github.com/jive-sh/jive-abstract-app-expo/blob/0790d325f5275da2c36e64880ba4efae8923eaa0/src/template/index.ts#L1-L4), [web exports](https://github.com/jive-sh/jive-abstract-app-expo/blob/0790d325f5275da2c36e64880ba4efae8923eaa0/src/internal/commands/cicd/build.ts#L95-L103), [output folder](https://github.com/jive-sh/jive-abstract-app-expo/blob/0790d325f5275da2c36e64880ba4efae8923eaa0/src/internal/common/constants.ts#L3-L4)) |
| `jive-abstract-app-cloudflare-pages` | `src/index.html` in the starter site, `dist/` for publication | The starter bundles its HTML with Bun. You can use any generator whose `build` script produces `dist/index.html` and the site's assets. | Built ([starter](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages/blob/44eda789e8a354bd08ac9a6848b3501425148f7e/src/template/package.json#L12-L16), [build hook](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages/blob/44eda789e8a354bd08ac9a6848b3501425148f7e/src/internal/commands/cicd/build.ts#L8-L16), [output check](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages/blob/44eda789e8a354bd08ac9a6848b3501425148f7e/src/internal/modules/site/impl.ts#L12-L31)) |
| `jive-abstract-app-github-pages` | `src/index.html` in the starter site, `dist/` for publication | The build checks for `dist/index.html`, writes `.nojekyll` and manages `CNAME` according to the configured domain. | Built ([starter](https://github.com/jive-sh/jive-abstract-app-github-pages/blob/dfb59ecf96f9d24cd756da3054b8201add751256/src/internal/public/scaffold.ts#L113-L114), [site build](https://github.com/jive-sh/jive-abstract-app-github-pages/blob/dfb59ecf96f9d24cd756da3054b8201add751256/src/internal/modules/site/impl.ts#L23-L50), [Pages files](https://github.com/jive-sh/jive-abstract-app-github-pages/blob/dfb59ecf96f9d24cd756da3054b8201add751256/src/internal/common/constants.ts#L6-L20)) |
| `jive-abstract-agentic-workflow` | `src/index.ts`, `workflows/*.bpmn`, `src/generated/` | Export step definitions from `src/index.ts`. The compiler checks each BPMN diagram against the package exports and writes the workflow definitions and lists to `src/generated/`. | Built ([compiler inputs](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/ec76602d74559af29c6761c3e84d52869844d7b5/src/compile-workflow-package.ts#L83-L107), [generated exports](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/ec76602d74559af29c6761c3e84d52869844d7b5/src/cicd/hooks.ts#L30-L42)) |
| `jive-abstract-resource-provider` | `src/index.ts` | The `defineResourceProvider` definition for a `jive-resource-provider-<kind>` package (resource types, ID formats, permissions and operations) | Built ([provider definition](https://github.com/jive-sh/jive-abstract-resource-provider/blob/99012b76128f04825c21b335a27a742cbd1d3fe9/src/template/src/index.ts#L20-L51), [type checks](https://github.com/jive-sh/jive-abstract-resource-provider/blob/99012b76128f04825c21b335a27a742cbd1d3fe9/src/internal/public/provider.ts#L295-L307)) |
| `jive-abstract-organization` | `src/index.ts` | Use `createOrganization` to declare connectors, workflows, resources, teams, repository and workflow grants, and `require2FA` rules. `jive-organization cicd build` generates the Convex app in `dist/convex/`. | Built ([configuration](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/src/build/build-organization.ts#L624-L664), [generated files](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/src/build/build-organization.ts#L851-L874)) |
| `jive-abstract-connector` | `src/component/` | The Convex component: `convex.config.ts`, `schema.ts` and its functions. Since 0.35.0 a connector trusts its caller: the installing organization authorizes every call in its own code and passes `connection`, `organization` and the resource's immutable ID, so the connector keeps no grants. Its deprecated `grants` table stays only so live deployments can drain it with `connection.clearGrants` before a later release removes it | Built ([README](https://github.com/jive-sh/jive-abstract-connector/blob/0fbdbe620ce3c72050bc1a633242a5f92f51d57f/README.md#L499-L505)) |
| | A private Cloudflare Worker | Each external connector will run behind the Connector Gateway with no public routes. The gateway will call its `WorkerEntrypoint` over a service binding. The abstraction will handle sealed connection credentials without exposing general-purpose storage to connectors. Organization-local connectors will stay in Convex. None is offered now that `jive-connector-workpool-convex` is retired ([jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)). | Decided, not built (recorded 2027-01-01 in [jive-sh/jive-abstract-connector#30](https://github.com/jive-sh/jive-abstract-connector/issues/30)) |
| `jive-abstract-connector` | `src/component/<module>.ts` | The provider names a module for each resource type. The connector implements it. For example, `jive-connector-npm` implements the `package` and `organization` types in `packages.ts` and `organizations.ts`. | Built ([provider module names](https://github.com/jive-sh/jive-resource-provider-package-registry/blob/e5c87f78504066100488cef66cedff0fb250dbdb/src/internal/public/package-registry.ts#L64-L85), [packages](https://github.com/jive-sh/jive-connector-npm/blob/cba4158083fc3ea123c0b1dbec15f539a38721ee/src/component/packages.ts#L1-L3), [organizations](https://github.com/jive-sh/jive-connector-npm/blob/cba4158083fc3ea123c0b1dbec15f539a38721ee/src/component/organizations.ts#L1-L3)) |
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
