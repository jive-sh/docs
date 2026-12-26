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
| `jive-connector-*` | A **connector**: connects an organization to one outside system | `jive-connector-cloudflare` |
| `jive-agentic-workflow-*` | A **workflow** | `jive-agentic-workflow-skill-refinement` |

Everything after the prefix is the package's own name. Jive reads nothing more from it: `jive-abstract-app-expo` and
`jive-abstract-app-github-pages` are two abstractions, and neither is a kind of some `jive-abstract-app`. What a
package extends is its dependency on that abstraction, in its `package.json`.

The 14 legacy pre-rename `jive-connector-<kind>-<vendor>` and `jive-abstract-connector-<kind>` packages are retired and
have zero active code dependents (3 legacy GitHub repositories deleted); npm unpublish is tracked in
[jive-sh/jive-abstract-connector#1](https://github.com/jive-sh/jive-abstract-connector/issues/1).

## How the CLI finds packages by name

- `jive create <kind words…>` makes a package from the abstraction named `jive-abstract-` followed by the words joined
  with hyphens: `jive create app expo` scaffolds a package extending `jive-abstract-app-expo`. **Built** (jive 0.11.0).
- `jive provision <kind> <name>` makes sure a resource exists through the connector the organization configured for
  that kind ([Provisioning](/resources/provision/)).

## An abstraction's CLI drops "abstract"

**Built.** An abstraction ships a CLI named without "abstract", which an extending package's hooks call:
`jive-abstract-library` ships `jive-library`, so a library's build hook is `jive-library cicd build`.
