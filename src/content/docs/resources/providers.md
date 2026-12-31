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
| observability | metric, monitor, log, dashboard | jive-connector-maple |
| object-store | bucket | jive-connector-cloudflare |
| classifier | classifier | jive-connector-typesafe |
| skill-files | library | No connector offered yet |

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
component performs the permitted operation instead, as GitHub Pages publishing does
([Static site publishing](#static-site-publishing-github-pages)). See [Credentials in pipelines](/resources/credentials/), [Connecting an account](/resources/connect/),
[Webhooks](/resources/webhooks/), and [Provisioning](/resources/provision/).

### Static site publishing (GitHub Pages)

**Built** ([`jive-resource-provider-static-site-host`](https://github.com/jive-sh/jive-resource-provider-static-site-host/tree/30784cb35e5b46fdf0e3a3209e821f9aee1f7211)
`0.3.0+`, [`jive-connector-github`](https://github.com/jive-sh/jive-connector-github) `0.11.0+`, and
[`jive-abstract-app-github-pages`](https://github.com/jive-sh/jive-abstract-app-github-pages) `0.8.0+`). A static site
extending `jive-abstract-app-github-pages` publishes through its organization's `static-site-host.site` resource. The
organization's GitHub connector keeps the GitHub sign-in sealed and writes the files to the repository's `gh-pages`
branch itself, so no deploy key, GitHub token or other credential that writes to GitHub ever leaves the connector, and
nothing goes through Convex storage.

The deploy job calls each operation as a resource provider method through the Jive command line,
`jive org <owner> on static-site-host.site <action> --input @<file>`
([`jive org … on`](https://github.com/jive-sh/jive/blob/92847298b66fcc422acb90930f731dd4f07aa005/README.md#commands),
`@jive-sh/jive` 0.37.0). In a GitHub Actions job, the command line signs in with the job's OIDC token, reads the
organization's live connector schemas through `POST /ci/connectors/discover`, and calls the action through
`POST /ci/connectors/on`. The organization's server resolves the connection bound to the repository and runs the
action under the job's verified holder
([`connectors:on`](https://github.com/jive-sh/jive-abstract-organization/blob/2d6a8b33a1bd2b69e4c5592db22f7a92a816fe85/README.md#generic-cli-v2-connector-apis-connect-disconnect-discover-on)).
`<owner>` is the repository's GitHub owner in lowercase, and the site's id is `<owner>/<repository>`.

| Operation | Takes | Answers |
| --- | --- | --- |
| `publishedFiles` | Only the site's `id` | `{ status: "found", headSha, files: [{ path, sha }] }`: the commit `gh-pages` is at (`null` before the first publish) and each file it holds |
| `stageFiles` | `files: [{ path, contentBase64 }]` | `{ status: "staged", files: [{ path, sha }] }` once GitHub holds each file's contents |
| `publish` | `files: [{ path, sha }]`, `message`, optional `expectedHeadSha` (`string \| null`) | `{ status: "published", revision }`, the new commit |
| `publication` | `revision` | `building`, `served`, or `failed` with a `reason` |

Each takes the site's `publish` permission and may answer `missing` for a site the host has no record of. A file is
named by its path from the site's root and its git blob SHA-1: the SHA-1 of `blob <byte length>\0` followed by its
bytes, as 40 lowercase hex digits. A deploy:

1. names each file of the built site by its path and blob SHA-1;
2. runs `publishedFiles` to read what `gh-pages` serves now;
3. runs `stageFiles` only for the files whose blob `gh-pages` doesn't hold, each contents once, in calls within
   `siteFileLimits`, and checks each blob the connector answers against the bytes it sent;
4. runs `publish` with the whole manifest, every file the site is to serve and nothing else, and `expectedHeadSha` set
   to the head `publishedFiles` read. The connector commits exactly those files on that head and moves `gh-pages`, never
   another branch, only as a fast-forward, so a deploy that published meanwhile is never overwritten;
5. runs `publication` every 5 seconds until GitHub Pages serves the commit, failing when its build fails or after
   10 minutes.

`siteFileLimits`, exported by the provider, holds what connectors enforce and a deploy keeps under. Convex carries each
call's arguments, at most 16 MiB (5 MiB in a Node.js action) and 8,192 elements per array
([Convex's limits](https://docs.convex.dev/production/state/limits)):

| Limit | Value | Bounds |
| --- | --- | --- |
| `mostFiles` | 5,000 | Files in a site: a `publish` manifest or a `publishedFiles` answer |
| `mostStagedBytes` | 2 MiB | File contents in one `stageFiles` call, counted before base64, so a larger file can't be published |
| `mostStagedFiles` | 100 | Files in one `stageFiles` call |
| `longestPath` | 1,024 | UTF-16 code units in a file's path |

What the connector checks before it writes anything:

- **Only a deploy job publishes, and only its own site.** The organization's server decides who is asking from the ID
  token's claims, never from what the job sends. A deploy job is `repository:<id>`, and what lets it publish is the
  organization's grant of `publish` on the repository's own site, pinned to the repository's GitHub ID. The connector
  first checks that GitHub has that ID at the site's owner and name, without following a redirect, so a repository moved
  to another owner makes the call fail. A pull request's or a build's job is `ci-job:<id>`, which the connector refuses
  `publishedFiles`, `stageFiles` and `publish` whatever it was granted.
- **A publish never changes the domain.** The connector reads the manifest's `CNAME` from GitHub: it must name the
  domain the site is served at now, and a site served at a domain must keep its `CNAME`. Changing the domain takes
  `administer`, through `sites.update` or `sites.setup`, as does creating the Pages site or changing its source.
  `sites.setup` runs when the organization deploys
  ([Organization-side resource wiring](#organization-side-resource-wiring-and-setup)).
- **The manifest is a site.** Paths are relative, each named once, none `..`, `.git` or under `.github`, and none both a
  file and a folder; `index.html` and `.nojekyll` are at the root. A blob GitHub doesn't hold is refused.

GitHub limits how many objects an account creates
([secondary rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)). Text files
are staged in one request per `stageFiles` call and any other file in one request each, so a first deploy of a site
with hundreds of images can be slow or fail; a later deploy stages only what changed.

Earlier versions put a credential that writes to GitHub in the job. `jive-connector-github` 0.9.x and 0.10.x issued an
ephemeral SSH deploy key through `POST /ci/connectors/issue`, which `jive-abstract-app-github-pages` 0.5.0 to 0.7.0
pushed `gh-pages` with, and providers before 0.3.0 published a gzipped tar from `archiveUrl`. GitHub refuses deploy keys
in an organization that disables them (`deploy_keys_enabled_for_repositories: false`, as `jive-sh` does), so both are
gone. A deploy key a 0.9 or 0.10 connector registered stays on GitHub, titled `jive-pages-deploy:<expiry>`, until
someone deletes it in the repository's settings.

### Observability (Maple)

**Built** ([`jive-resource-provider-observability`](https://github.com/jive-sh/jive-resource-provider-observability/tree/fb08fb44eab1adee67717262ac5ea80399f6fc53)
`0.3.1`, [`jive-connector-maple`](https://github.com/jive-sh/jive-connector-maple/tree/e6bfd2df3d943be22dbddb4836048d2298470842)
`0.4.2`). The `observability` resource provider defines four namespace-scoped resource types—all case-sensitive, with
`namespace` as their reach segment—implemented by `jive-connector-maple` as a Convex component on the organization's own
server:

| Resource type | ID format | Permissions | CRUD & custom operations | Notes |
| --- | --- | --- | --- | --- |
| `metric` | `<namespace>/<name>` | `read`, `ingest` | `list`, `get`, `ingest`, `ingestBatch`, `query` | Created implicitly on ingest (`create`, `update`, and `remove` are refused). `ingestBatch` authorizes at `<namespace>` (`createdIn`); `query` supports `avg`, `sum`, `min`, `max`, `count`, `p95`, and `p99`. |
| `monitor` | `<namespace>/<monitor>` | `read`, `write` | `create`, `get`, `list`, `update`, `remove`, `status`, `mute`, `unmute` | Supports `metric`, `log`, or provider-native `raw` queries; `windowSeconds` must be whole minutes in `60..86400`; `status` returns `ok`, `warn`, `alert`, or `noData`. |
| `log` | `<namespace>/<stream>` | `read`, `ingest` | `list`, `get`, `ingest`, `query` | Created implicitly on ingest (`create`, `update`, and `remove` are refused). `ingest` accepts `debug`, `info`, `warn`, `error`, and `fatal` entries; `query` paginates by cursor. |
| `dashboard` | `<namespace>/<dashboard>` | `read`, `write` | `create`, `get`, `list`, `update`, `remove` | Supports relative or absolute `timeRange`, `refreshIntervalSeconds`, collapsible/tabbed `sections`, `metric`/`promql`/`custom` `variables`, typed `widgets`, and optimistic concurrency via `expectedVersion`. Returns the live dashboard URL on every read, create, and update. |

Callers invoke observability actions through the Jive CLI against the organization's server:

```sh
jive org <org> on observability.metric list --namespace cicd
jive org <org> on observability.metric query --id cicd/ci.step.duration --from <ms> --to <ms> --aggregation p95
jive org <org> on observability.metric ingestBatch --id cicd --input -
jive org <org> on observability.monitor status --id prod/high-error-rate
jive org <org> on observability.log query --id prod/api-gateway --from <ms> --to <ms> --severity error
jive org <org> on observability.dashboard list --namespace cicd
```

`jive-connector-maple` keeps both the Maple CLI API key and its managed OTLP token source secret sealed under
`CONNECTION_KEY` inside the organization's Convex component. Its `connection.issue` always returns `unavailable`:
users, workflows, and CI jobs act through the organization server with zero raw Maple credentials or GitHub Actions
secrets. See [Connecting Maple](/resources/connect/#connecting-maple) for device sign-in, US/EU regions, and required
permissions, [CI/CD step telemetry](/packages/cicd/#step-telemetry), [Workflow step telemetry](/workflows/#workflow-step-telemetry),
and [Observability and telemetry](/organizations/#observability-and-telemetry).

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
the generic connector CI routes. A static site now publishes through `POST /ci/connectors/discover` and
`POST /ci/connectors/on`, with `jive-abstract-app-github-pages` `0.8.0+` and `jive-connector-github` `0.11.0+`
([Static site publishing](#static-site-publishing-github-pages)). The following shipped modules remain **legacy
deviations being removed**, not target architecture:

| Shipped module | What it currently does | Why it is a legacy deviation |
| --- | --- | --- |
| [`app/connectors/npm-provision.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/connectors/npm-provision.ts) | npm-specific CI provisioning route (`/ci/package-registry/provision`) | Hardcodes `npm` in the organization abstract and runs package setup during package CI instead of via generic `setup` on organization deploy |
| [`app/compute`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/compute) | Compute/DigitalOcean-specific functions, launcher tables, and worker report routes (`/ci/compute/*`) | Provider-specific compute and launcher logic baked into the organization abstract |
| `connectorAppEnv` in [`app/connectors/install.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/connectors/install.ts#L13-L26) | Hardcoded connector environment variables (`WORKER_REPORT_URL`, `NPM_REGISTRY_URL`, `CONVEX_OAUTH_*`, `JIRA_OAUTH_*`) | Leaks connector-specific environment schemas into `jive-abstract-organization` |
| [`app/workflows`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/workflows), [`app/comments`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/comments), [`app/worker-access`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/worker-access) | Workflow execution runtime, proposals, spending/admission controls, diagram comments, and worker-token/access APIs | Workflow runtime and UI concerns belong outside `jive-abstract-organization`'s generic wiring boundary |
| [`app/dependencies`](https://github.com/jive-sh/jive-abstract-organization/tree/e59d0a2c0ffa87e205a9359038b17303a06c6576/app/dependencies) | In-org GitHub commit and lockfile-preparation machinery (`dependencies:add`) | Self-mutating repository dependency automation does not belong in the organization wiring abstract |
