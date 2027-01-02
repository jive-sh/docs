---
title: Package index API
description: List public Jive packages by kind through the server API and learn how the planned static catalog differs.
---

Jive keeps an index of the public npm packages that follow the [package naming conventions](/packages/names/), so the
app, `jive` and daemons can list what exists without searching npm. Anyone can read it without credentials.

Each package has one of four kinds, set by the start of its name:

| `kind` | npm name starts with |
| --- | --- |
| `abstraction` | `jive-abstract-` |
| `connector` | `jive-connector-` |
| `resource-provider` | `jive-resource-provider-` |
| `workflow` | `jive-agentic-workflow-` |

Use the Convex API in `@jive-sh/server` to list packages. The
[planned replacement](https://github.com/jive-sh/package-index/issues/1) is a static catalog. Its
[initial snapshot](https://github.com/jive-sh/package-index/blob/e6dc865b2fd3f8ed9ba78059732a6956bf1e3461/index.json)
contains no packages and has no update timestamp.

| Source | Status | Read it with |
| --- | --- | --- |
| [`@jive-sh/server`](#from-jive-shserver) | **Built** on Convex | `GET <site>/package-index`, or the Convex query `packageIndex:list` |
| [`jive-sh/package-index`](#static-catalog-jive-shpackage-index) | **Built** in `@jive-sh/edge`. Publication is pending. | `GET https://raw.githubusercontent.com/jive-sh/package-index/main/index.json` |

## From `@jive-sh/server`

**Built** ([packageIndex.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/packageIndex.ts#L8-L58),
[http.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L164-L177)).
Use the server's Convex HTTP Actions origin for this route. The
[production deployment](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/README.md#L1016-L1019)
is `adventurous-viper-740`, so its HTTP Actions origin is `https://adventurous-viper-740.convex.site`.
Use the corresponding `.convex.site` origin if the deployment changes. The custom domain `https://api.jive.sh`
serves the Convex client API.

```sh
curl 'https://adventurous-viper-740.convex.site/package-index?kind=resource-provider'
```

The optional `kind` query parameter takes one of the four kinds above. Omit it to read every kind. A value that is no
kind, or a repeated `kind`, gets HTTP 400 with
`{ "error": "kind must be abstraction, connector, resource-provider, or workflow." }`. Every answer allows any origin
(`access-control-allow-origin: *`).

The HTTP 200 response is a JSON array sorted by package name, of at most 2,048 entries. Each entry has exactly four
fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | The name on npm |
| `kind` | string | `abstraction`, `connector`, `resource-provider`, or `workflow` |
| `firstSeenAt` | number | When Jive first indexed the name, in milliseconds since the Unix epoch |
| `npmUrl` | string | The package's HTTPS page on npm |

```json
[
  {
    "name": "jive-agentic-workflow-skill-refinement",
    "kind": "workflow",
    "firstSeenAt": 1796178841454,
    "npmUrl": "https://www.npmjs.com/package/jive-agentic-workflow-skill-refinement"
  }
]
```

Convex clients get the same result from the public query `api.packageIndex.list({ kind: "resource-provider" })` in
`@jive-sh/server-client`. Pass `{}` to read every kind.

**How it stays current.** A Convex cron job reads npm's replication API once a minute. It adds each new name with the
time it first saw it, and removes a name npm no longer lists, such as an unpublished package. A scan that fails part
way removes nothing
([crons.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/crons.ts#L10)).
Setting the deployment variable `DISABLE_CONVEX_PACKAGE_INDEXER` to `true` stops this job for the move to
`@jive-sh/edge`; the index then keeps what it last stored
([deploymentVariables.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/model/deploymentVariables.ts#L21-L22)).

## Static catalog: `jive-sh/package-index`

**Built in code, not yet published.** `@jive-sh/edge`'s package indexer is to take over from the Convex cron job, so
daemons and CLIs can poll a static file instead of a live Convex backend. Every 15 minutes it walks npm for the same
four name prefixes, reads each package's latest manifest, and commits `index.json` to
[`jive-sh/package-index`](https://github.com/jive-sh/package-index) when the catalog changed
([package-indexer.ts](https://github.com/jive-sh/edge/blob/7811424e311b959ce796c37928c58c4966fc1783/src/lib/package-indexer.ts#L442-L577),
[jive-edge.ts](https://github.com/jive-sh/edge/blob/7811424e311b959ce796c37928c58c4966fc1783/src/workers/jive-edge.ts#L13)).
In the same pass it syncs each connector's webhook rules
([Connector manifest sync and public package index](/resources/webhooks/#connector-manifest-sync-and-public-package-index)).

The worker has not committed a catalog yet: at
[e6dc865](https://github.com/jive-sh/package-index/blob/e6dc865b2fd3f8ed9ba78059732a6956bf1e3461/index.json), the
repository's only commit, `index.json` is `{ "schemaVersion": 1, "updatedAt": null, "packages": [] }`. Read
`@jive-sh/server` until `updatedAt` is set.

Once published, `index.json` has `schemaVersion` `1`, `updatedAt` as the ISO 8601 time of the commit, and
`packages`, sorted by name
([package-indexer.ts](https://github.com/jive-sh/edge/blob/7811424e311b959ce796c37928c58c4966fc1783/src/lib/package-indexer.ts#L61-L76)).
Each package has exactly six fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | The name on npm |
| `kind` | string | `abstraction`, `connector`, `resource-provider`, or `workflow` |
| `version` | string | The package's latest version on npm |
| `description` | string | The manifest's `description`, or an empty string |
| `npmUrl` | string | The package's HTTPS page on npm |
| `hasWebhookIngress` | boolean | Whether the manifest declares a valid `jive.connector.webhookIngress` |

Unlike the server's answer, it has no `firstSeenAt`.

The repository also holds `blocklist.json` and `attestations.json`, each `{ "schemaVersion": 1, "updatedAt": null,
"entries": [] }`. Nothing writes them yet: the indexer commits only `index.json`.
