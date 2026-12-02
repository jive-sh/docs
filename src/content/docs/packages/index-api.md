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
