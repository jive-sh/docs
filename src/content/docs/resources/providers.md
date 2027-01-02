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
| Provider abstraction | jive-abstract-resource-provider | Shared provider DSL, wire validators, contract checks, manifest schema and the `jive-resource-provider` CLI |
| Resource provider | jive-resource-provider-git-host | Resource types and each type's CRUD contract (extends `jive-abstract-resource-provider`) |
| Connector abstraction | jive-abstract-connector | Connections, sealed credentials, the per-call gate, `resolve` and `connection.issue`, the Convex component shape and the `jive-connector` CLI |
| Implementation | jive-connector-github | The Convex component that calls GitHub (extends `jive-abstract-connector`; browser extension page-flow automation was dropped for v1, and the `jive-sh/extension` repository no longer exists) |

`jive-abstract-resource-provider` supplies the `jive-resource-provider` CLI for scaffolding, building, auditing and
publishing `jive-resource-provider-<kind>` packages, and `jive-abstract-connector` supplies the `jive-connector` CLI
for connector implementations.

## Providers and resource types

| Provider | Resource types | Implementation |
| --- | --- | --- |
| git-host | organization, repository, pullRequest | jive-connector-github |
| package-registry | organization, package | jive-connector-npm |
| static-site-host | site | jive-connector-github (GitHub Pages), jive-connector-cloudflare (Cloudflare Pages, with pull request previews) |
| domain-host | zone, record, recordSet | jive-connector-cloudflare |
| backend-host | server, deployment | jive-connector-convex, jive-connector-cloudflare |
| task-board | board, task | jive-connector-jira |
| compute | worker, filesystem | jive-connector-digitalocean |
| observability | metric, monitor, log, dashboard | jive-connector-maple |
| object-store | bucket | jive-connector-cloudflare |
| classifier | classifier | jive-connector-typesafe |
| agentic | generative-inference | No connector offered yet |
| skill-files | library | No connector offered yet |

This documentation site, `docs.jive.sh`, is a `static-site-host.site` on `jive-connector-cloudflare`
([Static site publishing (Cloudflare Pages)](#static-site-publishing-cloudflare-pages)).

- **`workpool`** is retired. On 2027-01-02 Alex retired
  [`jive-resource-provider-workpool`](https://github.com/jive-sh/jive-resource-provider-workpool/tree/8b42bb29d3245f1e5e3e752cd79e1d27f277a414)
  and
  [`jive-connector-workpool-convex`](https://github.com/jive-sh/jive-connector-workpool-convex/tree/4296f4b7606ab1762fa53bd61e35505ef29141a6)
  before any organization installed them
  ([jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)). Coordinating workers across laptops and cloud machines is moving into
  `@jive-sh/workflow-platform` and `jive-abstract-organization`. `@jive-sh/workflow-platform` 8.12.0 ships the first
  part, a worker pool in the platform's own Convex component, 8.13.0 adds the worker loop that registers with it, and
  8.14.0 lets the engine send its tasks to the pool. No organization turns that on and nothing starts that worker loop
  yet ([Where steps run](/workflows/#where-steps-run)).
- **`agentic`**
  ([`jive-resource-provider-agentic`](https://github.com/jive-sh/jive-resource-provider-agentic/tree/4a365231bed1cf9bd8c4ba041e6e5b25b14dc3fb)
  `0.1.1`) defines one resource type, `generative-inference`: a model subscription with the ID `<subscription>`.
  Its `read` permission covers `get` and `list`. Its `generate` permission covers two operations: `capacity`, a
  read-only query for the subscription's remaining allowance for a model, and `generate`, which produces text with an
  exact model and reports the call's token use and cost. The outside service owns the subscription, so a connector
  refuses `create`, `update` and `remove`. Workflows choose models for it through model groups
  ([Model groups](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#model-groups-0310)).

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
[jive-sh/server#7](https://github.com/jive-sh/server/pull/7)). The organization's server identifies each caller itself:
a person by the session Jive's main server syncs to it (`jive_org_…`, `jive-abstract-organization` `0.83.0+`), a
pipeline job by its GitHub Actions ID token, and a compute worker by the session its launch is bound to. Before the
system's code receives the opened credential, every call passes two kinds of check: the caller must hold permission on
the resource, and the connection must belong to the organization, reach the resource and enable its resource type.
Neither a client nor a job receives the connection token.

Where the caller's permission is checked is moving from connectors to the organization's own code:

- **Released.** `jive-abstract-organization` `0.107.1`, the latest release on npm, and connectors built on
  `jive-abstract-connector` `0.34.x` check each call against a `grants` table inside every connector component, which the
  organization fills through `connection.allow`. The `jive-sh` organization runs these versions
  ([jive-sh/organization at 50e4657](https://github.com/jive-sh/organization/blob/50e4657c4066cd694b55ee2df76c05cc4a02687e/package.json)).
- **Built on `main`, not yet deployed.**
  [`jive-abstract-connector` `0.35.0`](https://github.com/jive-sh/jive-abstract-connector/blob/0fbdbe620ce3c72050bc1a633242a5f92f51d57f/README.md#the-gate)
  (released on npm), the connectors built on it (on `main`) and `jive-abstract-organization` `0.112.0+` (on `main`, not
  yet released) move every permission check into organization code
  ([`app/connectors/authorization.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/connectors/authorization.ts)).
  The organization checks each caller (a person's teams, a repository's `deploy` or `ci` grants, a workflow's grants)
  against its compiled policy, then calls the connector with only `connection` and `organization`. The connector checks
  only ownership, reach and enabled resource types, and no longer evaluates what the caller may do. Connector-local
  `grants` tables are deprecated: each connector keeps the table only until `connection.clearGrants({ limit? })` has
  drained it, and a later release removes it. The cutover is tracked in
  [jive-sh/jive-abstract-organization#64](https://github.com/jive-sh/jive-abstract-organization/issues/64).

Every resource type defines `create`, `get`, `list`, `update`, and `remove`, plus any declared operations—including an
optional `setup` operation that accepts a reference to another resource. IDs are parsed before use; rename destinations
and secondary resource arguments are checked too. A grant can pin the provider's immutable resource ID. An
implementation that cannot safely honor a pin must refuse that operation.

Since `jive-abstract-connector` `0.35.0`, every resource type also has `resolve({ connection, organization, name })`,
which turns a human-readable name into the provider's immutable ID. It answers `{ status: "resolved", immutableId }`,
`{ status: "not_found" }` or `{ status: "refused", reason }`. A connector that can look the name up at the provider
implements `system.resolve`. Otherwise `resolve` answers the parsed ID without opening the credential. When a connector
implements `system.resolve`, its `get`, `update`, `remove` and resource operations also accept the opaque immutable
ID. On `main`, after the organization authorizes a call, it resolves each target ID that no declaration or grant already
pins, passes the connector the immutable ID, and fails closed on `not_found` or `refused`. A connector built before
`0.35.0` has no `resolve`, so the organization passes it the name as given.

A pipeline exchanges its OIDC identity with the organization's server (or Jive's main server for legacy npm paths) for
the credential its step is permitted to use: a connector's `connection.issue` mints a credential for one resource grant,
such as GitHub's one-hour `GITHUB_TOKEN` or Cloudflare's five-minute `CLOUDFLARE_API_TOKEN`
([Credentials an organization's server issues](/resources/credentials/#credentials-an-organizations-server-issues)).
Where a provider cannot issue a sufficiently narrow credential, the component performs the permitted operation instead,
as static site publishing does on GitHub Pages and on Cloudflare Pages
([Static site publishing](#static-site-publishing-github-pages)). See [Credentials in pipelines](/resources/credentials/),
[Connecting an account](/resources/connect/), [Webhooks](/resources/webhooks/), and [Provisioning](/resources/provision/).

### Connector runtime: private Cloudflare Workers behind a Connector Gateway

**Decided, not built** (recorded 2027-01-01 in
[jive-sh/jive-abstract-connector#30](https://github.com/jive-sh/jive-abstract-connector/issues/30)). Connectors
currently run as Convex components in each organization's deployment, and no Connector Gateway exists. The following
changes are planned.

- **External connectors run as private Cloudflare Workers.** Each connector that calls an outside system (`github`,
  `digitalocean`, `cloudflare`, `convex`, `jira`, `maple`, `npm` and `typesafe`) runs as one private Cloudflare Worker
  with no public route. It serves every organization, so upgrading a connector no longer needs every organization to
  raise the package and redeploy its Convex deployment.
- **The Connector Gateway is the only way in.** The organization calls a connector by sending a signed per-organization
  request to one locked-down Connector Gateway Worker. The Gateway authenticates the organization, routes only to the
  connectors and connections mapped to it, and calls the connector Worker over Cloudflare Service Bindings (Workers RPC).
  A request for another organization's connection is refused with the same error as a connection that doesn't exist.
- **Authorization stays in the organization.** The organization's Convex code keeps every permission check, as on
  `main` today (above). Connectors keep no `grants` tables and store only sealed connection credentials.
- **Storage is limited to connection data.** The platform keeps sealed credentials, bounded connection metadata,
  organization OAuth client settings and Gateway mappings. Connectors get no general-purpose database, cache or timers.
- **Clients resume sign-in.** The [generated organization client](https://github.com/jive-sh/jive-abstract-organization/issues/85)
  passes a short-lived `continuationToken` back on each poll. The connector needs no table of pending sign-ins.
- **The [package indexer](https://github.com/jive-sh/edge/issues/2) deploys new versions.** When it detects a new
  connector release on npm, it deploys the private Worker and records the live version in the package index.
  The connector's deployment job waits for that version.
- **Webhook verification is under review.** The [Gateway proposal](https://github.com/jive-sh/jive-abstract-connector/issues/31)
  would verify signatures before forwarding events to Convex. The [shared ingress design](/resources/webhooks/)
  describes secret-free filtering and durable delivery. The order of signature verification and queuing is still open.
- **Discovery reads local metadata.** `connectors:discover`, `connectors:groups` and the Jive app read a copy of each
  connection's metadata in the organization's Convex deployment, with no call to a Worker.
- **Org-local connectors stay Convex components.** A connector whose state belongs in the organization's own database
  stays a Convex component with `auth: "none"`
  ([jive-sh/jive-abstract-connector#30](https://github.com/jive-sh/jive-abstract-connector/issues/30)). None is
  offered now that `jive-connector-workpool-convex` is retired
  ([jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)).
- **Self-hosted organizations choose.** A self-hosted organization either uses Jive's managed Connector Gateway or runs
  the same Gateway and connector Workers in its own Cloudflare account.

The work is tracked in [jive-sh/jive-abstract-connector#31](https://github.com/jive-sh/jive-abstract-connector/issues/31)
(the Gateway Worker), [jive-sh/jive-abstract-connector#33](https://github.com/jive-sh/jive-abstract-connector/issues/33)
(moving `jira`, `typesafe`, `maple` and `convex` first),
[jive-sh/jive-abstract-organization#81](https://github.com/jive-sh/jive-abstract-organization/issues/81) (calling
connectors through the Gateway) and
[jive-sh/jive-abstract-organization#82](https://github.com/jive-sh/jive-abstract-organization/issues/82) (the local
connection metadata).

### Static site publishing (GitHub Pages)

**Built** ([`jive-resource-provider-static-site-host`](https://github.com/jive-sh/jive-resource-provider-static-site-host/tree/15d1d754deb0c03d562c7bc9718fe2f7f125a5be)
`0.3.0+`, [`jive-connector-github`](https://github.com/jive-sh/jive-connector-github/tree/ca582fe73a9024fd249883cadc0aae60ed0d2ccd) `0.11.0+`, and
[`jive-abstract-app-github-pages`](https://github.com/jive-sh/jive-abstract-app-github-pages/tree/dfb59ecf96f9d24cd756da3054b8201add751256) `0.8.0+`). A static site
extending `jive-abstract-app-github-pages` publishes through its organization's `static-site-host.site` resource. The
organization's GitHub connector keeps the GitHub sign-in sealed and writes the files to the repository's `gh-pages`
branch itself, so no deploy key, GitHub token or other credential that writes to GitHub ever leaves the connector, and
nothing goes through Convex storage.

GitHub Pages has no pull request previews. A repository has one GitHub Pages site, so a pull request has no site of its
own to deploy to. The `jive.app-github-pages` block of `jive-abstract-app-github-pages` takes only `domain`, and its
schema rejects any other key. A package still on the legacy `jive.cicd` block must keep `cicd.deploy.previews` set to
`false` (`0.11.0+`). `jive-connector-github` implements `jive-resource-provider-static-site-host` `0.3.0`, which has no
preview operations. For previews, use Cloudflare Pages
([Static site publishing (Cloudflare Pages)](#static-site-publishing-cloudflare-pages)).

For GitHub Pages, the deploy job calls `jive org <owner> on static-site-host.site <action> --input @<file>`.
`<owner>` is the repository's GitHub owner in lowercase. The site ID is `<owner>/<repository>`.

**CI sign-in is moving to organization sessions.** The deploy hook
[runs the job's `jive`, or `bun x @jive-sh/jive`](https://github.com/jive-sh/jive-abstract-app-github-pages/blob/dfb59ecf96f9d24cd756da3054b8201add751256/src/internal/modules/jive-cli/impl.ts#L36-L62),
and does not run `jive login --ci` first. [CLI 0.50.0](https://github.com/jive-sh/jive/actions/runs/53237638712/job/164867244526)
[refuses connector calls in CI](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/org-connectors/impl.ts#L130-L144)
until [`jive login --ci`](/cli/#ci-sessions) has started a job session. That login needs an organization that serves
`POST /ci/session`, which no published `jive-abstract-organization` release has yet
([Organization CI sessions](/server/sessions/#organization-ci-sessions)).
[jive-sh/jive#49](https://github.com/jive-sh/jive/issues/49) tracks moving the Pages abstractions and organizations
over. After that move, the job exchanges its ID token once and calls `connectors:discover` and `connectors:on` with the
organization session. The organization resolves the repository's connection and runs the action under the job's
verified identity. The [older `/ci/connectors/*` routes](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/app/ci-gate/http.ts#L129-L138)
are deprecated.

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
  to another owner makes the call fail. A pull request's or a build's job is `ci-job:<id>`. Released connectors
  (`0.11.0` to `0.25.0`) refuse it `publishedFiles`, `stageFiles` and `publish` whatever it was granted. On `main`
  (`0.26.0`), where the organization checks every permission, a `ci-job` holder receives only the grants the
  organization scopes to `ci`, never its `deploy` grants.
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

### Static site publishing (Cloudflare Pages)

**Built** ([`jive-resource-provider-static-site-host`](https://github.com/jive-sh/jive-resource-provider-static-site-host/tree/15d1d754deb0c03d562c7bc9718fe2f7f125a5be)
`0.4.0+` for previews,
[`jive-connector-cloudflare`](https://github.com/jive-sh/jive-connector-cloudflare/tree/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86#static-sites-on-cloudflare-pages)
`0.6.1+`, and
[`jive-abstract-app-cloudflare-pages`](https://github.com/jive-sh/jive-abstract-app-cloudflare-pages/tree/44eda789e8a354bd08ac9a6848b3501425148f7e)
`0.1.0+`). A static site extending `jive-abstract-app-cloudflare-pages` publishes to Cloudflare Pages through its
organization's `static-site-host.site` resource on `jive-connector-cloudflare`, and every pull request can get its own
preview. This site, `@jive-sh/docs`, is one:

```json
{
  "jive": {
    "app-cloudflare-pages": {
      "domain": "docs.jive.sh",
      "previews": true
    }
  }
}
```

| Field | Meaning |
| --- | --- |
| `domain` | The bare lowercase production hostname, or `null` to serve production at `https://<project>.pages.dev/` |
| `previews` | When `true`, each pull request deploys an isolated preview at `https://pr-<number>.<project>.pages.dev/` |

The site's id is `<owner>/<name>`. Its Cloudflare Pages project is `<owner>-<name>` in lowercase, so `jive-sh/docs` is
`jive-sh-docs`; a name with dots or underscores, or longer than 58 characters, gets a deterministic 8-character
SHA-256 suffix instead. The connector creates a missing project on the first deploy without `administer` and without
touching custom domains or DNS. The organization's Cloudflare sign-in stays sealed in the connector, and the
repository holds no Cloudflare token.

A push or manual run on `main` publishes **Production** with the same four operations GitHub Pages uses
(`publishedFiles`, `stageFiles`, `publish` with `expectedHeadSha`, `publication`; see
[Static site publishing (GitHub Pages)](#static-site-publishing-github-pages)). The connector uploads through Cloudflare
Pages Direct Upload only the files Cloudflare doesn't hold yet. `publish` checks `expectedHeadSha` against the project's
current production deployment, then deploys to the project's production branch (`main`). When `domain` is set, the
deploy then attaches it to the Pages project (`static-site-host.site get` and `update`) and makes the DNS record set
`<zone>/<name>/cname` point at `<project>.pages.dev` through `domain-host.recordSet`, using `@` for an apex domain
(`jive-abstract-app-cloudflare-pages` `0.4.0+` with `jive-connector-cloudflare` `0.10.0+`). The deploy fails if any step
is refused.

A pull request publishes a **Preview** with three operations that take only the site's `preview` permission:

| Operation | Takes | Answers |
| --- | --- | --- |
| `stagePreviewFiles` | `files: [{ path, contentBase64 }]` | `{ status: "staged", files: [{ path, sha }] }` once the host holds each file's contents |
| `publishPreview` | `branch`, `files: [{ path, sha }]`, `message` | `{ status: "published", revision, url }`, where `url` is the preview deployment's own origin |
| `previewPublication` | `revision` | `building`, `served`, or `failed` with a `reason` |

Each may also answer `missing` for a site the host has no record of. The deploy publishes to the branch
`pr-<number>`, so the preview is served at the root of `https://pr-<number>.<project>.pages.dev/`. A preview:

- **never changes production.** `publishPreview` refuses the project's production branch, and the connector checks that
  Cloudflare made a `preview` deployment. `previewPublication` answers `missing` for a production revision. A preview
  deploy never calls `publishedFiles`, `publish`, `update` or `domain-host`, and a production deploy refuses a pull
  request event even when asked to run as `Production`.
- **runs on its own origin.** The preview's JavaScript never runs on the production origin, so it can't read
  production's cookies, storage or service workers, and root-relative links such as `/assets/app.js` work unchanged.
- **needs only `preview`.** A pull request's job is `ci-job:<repository id>`, since the organization's server lets in a
  deploy job only on `main` after a push or manual run. Its organization must grant that holder `preview` on the
  repository's own site, and `preview` can't publish production or change the site's domain.

Both [staging operations](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/src/component/cloudflare/sites.ts#L714-L758)
use the same `siteFileLimits` as GitHub Pages. `stageFiles` requires the site's `publish` grant, and
`stagePreviewFiles` requires `preview`. For each file, the connector returns the path and Git blob SHA-1 to the
deploy job. Pass those pairs to `publish` or `publishPreview`.

Cloudflare Pages uses a separate [BLAKE3 asset key](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/src/component/cloudflare/blake3.ts#L154-L169).
The connector appends the file extension without its leading dot to the Base64-encoded contents, hashes that
string and takes the first 32 hexadecimal characters. It checks which keys Pages already has, uploads only missing
assets and records the key for each `(path, sha)` pair. At publication, the connector
[looks up those keys](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/src/component/cloudflare/sites.ts#L788-L805)
and rejects any file the site has not staged.

### Observability (Maple)

**Built** ([`jive-resource-provider-observability`](https://github.com/jive-sh/jive-resource-provider-observability/tree/e107702c644a9f39f61569cc2415dac16c52b456)
`0.4.0`, [`jive-connector-maple`](https://github.com/jive-sh/jive-connector-maple/tree/6546b97e6223975687c0121183117911947a388b)
`0.6.0` on `main`, `0.5.0` on npm). The `observability` resource provider defines four namespace-scoped resource types—all case-sensitive, with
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

**Decided** (Alex, 2026-12-26). Deploy-time `setup` is **built** for resources an organization declares itself: its
`package.json` lists them under `jive.organization.namedResources`, each with a `provider`, `resourceType` and `id`, an
optional `connector` (`<connector>.<id>`), and an optional `setup` naming the resources and arguments `setup` takes.
Every organization deploy runs each declared `setup` through the internal `connectors:runDeploySetup`, which only the
deployment's own key can call (`jive-abstract-organization` `0.35.0+`;
[README](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#generic-organization-resource-wiring-and-deploy-time-setup)).
`jive-connector-npm`'s `packages.setup` creates a package and registers its trusted publisher this way, and
`jive-connector-cloudflare`'s `sites.setup` prepares a Cloudflare Pages site. The decided design:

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
- **Abstractions stay provider-agnostic.** Because the organization handles connector selection and `setup`, package
  abstractions such as `jive-abstract-library` remain registry-independent and speak only to generic
  `package-registry.package` resources through `@jive-sh/jive`.

## Organization boundary: current implementation vs target

**Decided** (Alex, 2026-12-26). In the target architecture, `jive-abstract-organization` owns **only** generic wiring
between installed connectors, workflows, and repositories: mounting connector components, holding organization keys for
in-process signing, resolving explicit (`<connector>.<id>`) or default `<resource-provider>` bindings, invoking
resource `setup` operations on organization deploy, and authenticating callers. It holds no provider-specific logic, no
system-specific routes, and no workflow runtime. Under the decided Connector Gateway runtime
([Connector runtime](#connector-runtime-private-cloudflare-workers-behind-a-connector-gateway)), it will call external
connectors through the Gateway and mount only org-local connectors as Convex components. None is offered now that
`jive-connector-workpool-convex` is retired
([jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)).

**Current implementation vs target** (`jive-abstract-organization` `0.114.0` on `main` at
[1882611](https://github.com/jive-sh/jive-abstract-organization/tree/188261152c2ea2ae2b2de5862baf652eb6cada65/app);
`0.107.1` is the latest release on npm). These legacy modules are already gone:

- `app/pipeline-sites` and the `/ci/pages/*` routes, removed in `0.48.0`
  ([jive-sh/jive-abstract-organization#12](https://github.com/jive-sh/jive-abstract-organization/issues/12)). A static
  site publishes through the generic connector routes instead, with `jive-abstract-app-github-pages` `0.8.0+` and
  `jive-connector-github` `0.11.0+` ([Static site publishing](#static-site-publishing-github-pages)).
- `app/connectors/npm-provision.ts` and its `/ci/package-registry/provision` route, removed in `0.63.0`. A package is
  created through `packages.setup` on organization deploy instead
  ([Organization-side resource wiring](#organization-side-resource-wiring-and-setup)).
- The connector environment variables `connectorAppEnv` hardcoded (`WORKER_REPORT_URL`, `NPM_REGISTRY_URL`,
  `CONVEX_OAUTH_*`, `JIRA_OAUTH_*`). Since `0.58.0`, it reads them from each connector's `jive.connector.environment`
  manifest ([`app/connectors/install.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/connectors/install.ts)).
- `app/worker-access`, removed in `0.74.0` (the cutover to `@jive-sh/workflow-platform` `5.6.0`), and the
  `/ci/compute/*` routes, removed in `0.98.0`: compute workers and filesystems run through `connectors:on`.

These shipped modules remain **legacy deviations being removed**, not target architecture:

| Shipped module | What it currently does | Why it is a legacy deviation |
| --- | --- | --- |
| [`app/compute`](https://github.com/jive-sh/jive-abstract-organization/tree/188261152c2ea2ae2b2de5862baf652eb6cada65/app/compute) | Wires `@jive-sh/workflow-platform`'s compute functions: the HTTP route a compute worker reports its result on, and the compute launcher's readback | Compute launcher wiring baked into the organization abstraction |
| [`app/workflows`](https://github.com/jive-sh/jive-abstract-organization/tree/188261152c2ea2ae2b2de5862baf652eb6cada65/app/workflows), [`app/comments`](https://github.com/jive-sh/jive-abstract-organization/tree/188261152c2ea2ae2b2de5862baf652eb6cada65/app/comments) | Wires `@jive-sh/workflow-platform` `7.0.0`'s workflow functions, workflow views, proposals and workflow comments under the organization's team authorization | Workflow runtime and UI concerns belong outside `jive-abstract-organization`'s generic wiring boundary |
| [`app/dependencies`](https://github.com/jive-sh/jive-abstract-organization/tree/188261152c2ea2ae2b2de5862baf652eb6cada65/app/dependencies) | In-org GitHub commit and lockfile-preparation machinery (`dependencies:add`) | Self-mutating repository dependency automation does not belong in the organization wiring abstraction |
