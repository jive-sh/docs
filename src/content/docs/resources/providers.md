---
title: Connectors
description: Connector contracts, the resource types a provider offers, and the connectors that implement them.
---

A provider is a kind of outside system an organization uses. Its connector supplies resources such as repositories,
packages or sites. Repositories and workflows declare only generic resources in their `package.json`, and the
organization wires those declarations to installed connectors and accounts.

## Packages

Connector packages follow the [package name](/packages/names/) conventions: abstractions are `jive-abstract-*`,
resource providers are `jive-resource-provider-*` (extending `jive-abstract-resource-provider`), and connectors are
`jive-connector-*`. Each package declares what it extends as a dependency in its `package.json`.

| Layer | Package | Defines |
| --- | --- | --- |
| Provider abstract | jive-abstract-resource-provider | Shared provider DSL, wire validators, contract checks, manifest schema and the `jive-resource-provider` CLI |
| Resource provider | jive-resource-provider-git-host | Resource types and each type's CRUD contract (extends `jive-abstract-resource-provider`) |
| Connector abstract | jive-abstract-connector | Connections, grants, credential handling, the Convex component shape and the `jive-connector` CLI |
| Implementation | jive-connector-github | The Convex component that calls GitHub (extends `jive-abstract-connector`; browser extension page-flow automation was dropped for v1 and `jive-sh/extension` is marked for deletion) |

`jive-abstract-resource-provider` supplies the `jive-resource-provider` CLI for scaffolding, building, auditing and
publishing `jive-resource-provider-<kind>` packages, and `jive-abstract-connector` supplies the `jive-connector` CLI
for connector implementations.

## Providers and resource types

| Provider | Resource types | Implementation |
| --- | --- | --- |
| git-host | organization, repository | jive-connector-github |
| package-registry | organization, package | jive-connector-npm |
| static-site-host | site | jive-connector-github |
| domain-host | zone, record | jive-connector-cloudflare |
| backend-host | server, deployment | jive-connector-convex, jive-connector-cloudflare |
| task-board | board, task | jive-connector-jira |
| compute | worker, filesystem | jive-connector-digitalocean |
| observability | metric, monitor, log | jive-connector-maple |
| object-store | bucket | jive-connector-cloudflare |
| classifier | classifier | jive-connector-typesafe |
| skill-files | library | jive-connector-skill-sync |

The resource providers above extend `jive-abstract-resource-provider` and are published under the current
`jive-resource-provider-<kind>` names alongside `jive-connector-<system>` connector implementations (migration tracked in
[jive-sh/jive-abstract-connector#9](https://github.com/jive-sh/jive-abstract-connector/issues/9)). All 14 legacy pre-rename
`jive-connector-<kind>-<vendor>` and `jive-abstract-connector-<kind>` packages have zero active code dependents (3
legacy GitHub repositories deleted); npm unpublish is tracked in
[jive-sh/jive-abstract-connector#1](https://github.com/jive-sh/jive-abstract-connector/issues/1). Jira operations remain
read only. Existing organizations must reuse their configured managed Convex target, exactly one per organization;
deployment must not provision a replacement target.

## Connections and calls

A connector is a dependency of an organization, and its Convex component runs in the organization's own server
(`jive-abstract-organization` 0.33.0+), not in Jive's main server.
[How an organization adds a connector](/resources/connect/#how-an-organization-adds-a-connector) shows the whole flow,
with a diagram. The outside system's sign-in ends at that server: for an OAuth or device sign-in, the component swaps
the grant for tokens and stores the resulting credential sealed in its own tables under `CONNECTION_KEY`. The
organization's server also stores the organization's P-256 passkey root key, per-`rpId` passkeys, and Ed25519 SSH key
(`keys:*`). A connector such as `jive-connector-npm` has it sign with a passkey only for the sites the connector's
identity declares ([Organization passkey setup](/resources/connect/#organization-passkey-setup-v1); central-server org passkey APIs were retired in
[jive-sh/server#7](https://github.com/jive-sh/server/pull/7)). The organization's server verifies the caller's account,
organization, and role from a short-lived `organizations:accessToken` signed by Jive's main server (or `workerOf` for
compute workers). Each operation checks organization ownership, connection reach, and resource permission before the
system's code receives the opened credential. Neither a client nor a job receives the connection token.

Every resource type defines `create`, `get`, `list`, `update`, and `remove`, plus any declared operations—including an
optional `setup` operation that accepts a reference to another resource. IDs are parsed before use; rename destinations
and secondary resource arguments require their own grants. A grant can pin the provider's immutable resource ID. An
implementation that cannot safely honor a pin must refuse that operation.

A pipeline exchanges its OIDC identity with the organization's server (or Jive's main server for legacy npm paths) for
the credential its step is permitted to use. Where a provider cannot issue a sufficiently narrow credential, the
component performs the permitted operation instead. See [Credentials in pipelines](/resources/credentials/),
[Connecting an account](/resources/connect/) and [Provisioning](/resources/provision/).

### Static site publishing (GitHub Pages)

**Built** (`jive-connector-github` `0.9.0+`, `jive-abstract-app-github-pages` `0.5.0+`, and
`jive-abstract-organization` `0.48.0+`). Static sites extending `jive-abstract-app-github-pages` publish directly to
their `gh-pages` branch through the organization server's generic connector CI routes, with no Convex `_storage`
archive uploads and no Pages-specific routes in `jive-abstract-organization`:

1. The deploy job requests a GitHub Actions OIDC token for the organization server (audience
   `jive-organization:<organization>`) and calls `POST /ci/connectors/discover` to resolve the organization's
   `static-site-host.site` connection.
2. The deploy job calls `POST /ci/connectors/issue` for the `static-site-host.site` `"publish"` grant on its
   repository. `jive-connector-github` (`0.9.0+`) verifies the grant, generates an ephemeral single-repository Ed25519
   SSH deploy key with a 10-minute TTL and scheduled automatic revocation, registers the key on that single GitHub
   repository, and returns `GITHUB_PAGES_DEPLOY_KEY`, `GITHUB_PAGES_REPOSITORY`, `GITHUB_PAGES_BRANCH`, and
   `expiresAt`.
3. `jive-abstract-app-github-pages` (`0.5.0+`) writes the key to a `0600` file inside a temporary directory (removed
   on exit), pushes one commit containing the built site directly to `gh-pages` over SSH with pinned GitHub host keys,
   and polls `POST /ci/connectors/call` (`sites.publication`) until GitHub Pages serves the pushed commit.

## Organization-side resource wiring and `setup`

**Decided** (Alex, 2026-12-26; not yet built):

- **Repositories stay connector- and account-free.** A repository declares only the generic resources it deploys to or
  uses in its `package.json`—by `<resource-provider>` and resource type, with no connector names, no account IDs, and
  no CI manifest `selectors`.
- **Organizations own the wiring.** An organization (`jive-abstract-organization`) declares its repositories and
  workflows and wires each declared resource to a specific installed connector and account (`<connector>.<id>`),
  falling back to the organization's default connector for that `<resource-provider>` when no explicit binding is set.
- **Cross-resource `setup` runs on organization deploy.** A resource type can define a `setup` operation taking another
  resource reference. When the organization deploys, it runs `setup` on the bound connector for each wired pair. For
  example, wiring a `package-registry.package` resource to a `git-host.repository` resource calls `setup` on the bound
  `package-registry` connector during organization deploy—creating the package if missing and registering trusted
  publishing before package CI runs, rather than during package CI.
- **Abstracts stay provider-agnostic.** Because the organization handles connector selection and `setup`, package
  abstracts such as `jive-abstract-library` remain registry-independent and speak only to generic
  `package-registry.package` resources through `@jive-sh/jive`.

## Organization boundary: current implementation vs target

**Decided** (Alex, 2026-12-26). In the target architecture, `jive-abstract-organization` owns **only** generic wiring
between installed connectors, workflows, and repositories: mounting connector components, holding organization keys for
in-process signing, resolving explicit (`<connector>.<id>`) or default `<resource-provider>` bindings, invoking
resource `setup` operations on organization deploy, and authenticating callers. It holds no provider-specific logic, no
system-specific routes, and no workflow runtime.

**Current implementation vs target** (`jive-abstract-organization` `0.48.0` at
[e59d0a2](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app)):
the legacy `app/pipeline-sites` module and `/ci/pages/*` routes were removed in `0.48.0`
([jive-sh/jive-abstract-organization#12](https://github.com/jive-sh/jive-abstract-organization/issues/12)), replaced by
the generic connector CI routes (`/ci/connectors/discover`, `/ci/connectors/issue`, and `/ci/connectors/call`) and
direct SSH branch pushes in `jive-abstract-app-github-pages` `0.5.0+` with `jive-connector-github` `0.9.0+`. The
following shipped modules remain **legacy deviations being removed**, not target architecture:

| Shipped module | What it currently does | Why it is a legacy deviation |
| --- | --- | --- |
| [`app/connectors/npm-provision.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/connectors/npm-provision.ts) | npm-specific CI provisioning route (`/ci/package-registry/provision`) | Hardcodes `npm` in the organization abstract and runs package setup during package CI instead of via generic `setup` on organization deploy |
| [`app/compute`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/compute) | Compute/DigitalOcean-specific functions, launcher tables, and worker report routes (`/ci/compute/*`) | Provider-specific compute and launcher logic baked into the organization abstract |
| `connectorAppEnv` in [`app/connectors/install.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/connectors/install.ts#L13-L26) | Hardcoded connector environment variables (`WORKER_REPORT_URL`, `NPM_REGISTRY_URL`, `CONVEX_OAUTH_*`, `JIRA_OAUTH_*`) | Leaks connector-specific environment schemas into `jive-abstract-organization` |
| [`app/workflows`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/workflows), [`app/comments`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/comments), [`app/worker-access`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/worker-access) | Workflow execution runtime, proposals, spending/admission controls, diagram comments, and worker-token/access APIs | Workflow runtime and UI concerns belong outside `jive-abstract-organization`'s generic wiring boundary |
| [`app/dependencies`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/dependencies) | In-org GitHub commit and lockfile-preparation machinery (`dependencies:add`) | Self-mutating repository dependency automation does not belong in the organization wiring abstract |
