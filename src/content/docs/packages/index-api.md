---
title: Package index API
description: Read public Jive package names by kind through HTTP or Convex.
---

`GET https://adventurous-viper-740.convex.site/package-index` returns the public npm names indexed under the
[package naming conventions](/packages/names/). The index checks npm once a minute. Anyone can read it without
credentials or a Convex client.

The optional `kind` query parameter accepts `abstraction`, `connector`, or `workflow`. Omit it to read all three
kinds. An invalid value or repeated `kind` receives HTTP 400.

```sh
curl 'https://adventurous-viper-740.convex.site/package-index?kind=workflow'
```

The HTTP 200 response is a JSON array sorted by package name. Each entry has exactly four fields.

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | The name on npm |
| `kind` | string | `abstraction`, `connector`, or `workflow` |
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

Convex clients can use the public query `api.packageIndex.list({ kind: "workflow" })` from
`@jive-sh/server-client` for the same result. Pass `{}` to read every kind.

## Worker-based indexing and `jive-sh/package-index`

**Decided** (replacing the Convex cron indexer above as `@jive-sh/edge` rolls out). Periodic npm indexing moves from
the one-minute Convex cron in `@jive-sh/server` to the Cloudflare Worker in `@jive-sh/edge`:

- **Static public catalog (`jive-sh/package-index`).** The Worker publishes the indexed package catalog—along with
  future package blocklists and third-party attestation files—to the public `jive-sh/package-index` repository so
  daemons and CLIs can poll static files cheaply without querying Convex.
- **Connector webhook rule sync.** In the same indexing pass, the Worker reads each connector's
  `jive.connector.webhookIngress` manifest descriptor from `package.json` and syncs it into D1
  `connector_ingress_rules` for `https://webhook.api.jive.sh/<connector>`.

See [Connector manifest sync and public package index](/resources/webhooks/#connector-manifest-sync-and-public-package-index)
for how the Worker indexer connects to shared webhook ingress.
