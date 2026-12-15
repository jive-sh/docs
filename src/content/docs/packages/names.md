---
title: Package names
description: The three prefixes a Jive package name can have, and how the CLI finds packages by name.
---

A package's name is part of the API: it says what the package is, and the CLI finds packages by their names.

## Three conventions

**Decided** (Alex, 2026-12-02). Jive's packages follow exactly three naming conventions:

| Prefix | What it is | Example |
| --- | --- | --- |
| `jive-abstract-*` | An **abstraction**: defines one kind of package, as an abstract class does. Other packages extend it. | `jive-abstract-library` |
| `jive-connector-*` | A **connector**: connects an organization to one outside system | `jive-connector-domain-host-cloudflare` |
| `jive-agentic-workflow-*` | A **workflow** | `jive-agentic-workflow-skill-refinement` |

Everything after the prefix is the package's own name. Jive reads nothing more from it: `jive-abstract-app-expo` and
`jive-abstract-app-github-pages` are two abstractions, and neither is a kind of some `jive-abstract-app`. What a
package extends is its dependency on that abstraction, in its `package.json`.

## How the CLI finds packages by name

- In the [CLI v2 preview](/cli/#create-a-package), `jive pkg create <kind words…>` joins the kind words with
  hyphens after `jive-abstract-`. For example, `jive pkg create app expo --repository team/mobile` uses
  `jive-abstract-app-expo`. The template names the package independently of the repository. Older CLIs use
  `jive create app expo` and support `--repository` from 0.28.0.
- Deploy hooks use [`jive provision <kind> <name>`](/resources/provision/) for a resource instance.
  The [pending organization commands](/cli/#pending-organization-commands) use a short provider name and
  a resource name, as in `git-host.site`.

## An abstraction's CLI drops "abstract"

**Built.** An abstraction ships a CLI named without "abstract", which an extending package's hooks call:
`jive-abstract-library` ships `jive-library`, so a library's build hook is `jive-library cicd build`.
