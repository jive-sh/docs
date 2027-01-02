---
title: Package names
description: The four prefixes a Jive package name can have, and how the CLI finds packages by name.
---

A package's name is part of the API: it says what the package is, and the CLI finds packages by their names.

## Four conventions

**Decided** (Alex, 2026-12-02; extended with `jive-resource-provider-*` in
[jive-sh/jive-abstract-connector#6](https://github.com/jive-sh/jive-abstract-connector/issues/6) and
[#9](https://github.com/jive-sh/jive-abstract-connector/issues/9)). Jive's packages follow four naming conventions:

| Prefix | What it is | Example |
| --- | --- | --- |
| `jive-abstract-*` | An **abstraction**: defines one kind of package, as an abstract class does. Other packages extend it. | `jive-abstract-library` |
| `jive-resource-provider-*` | A **resource provider** extending `jive-abstract-resource-provider`: defines the resource types, ID formats, permissions and operations for one kind of outside system | `jive-resource-provider-observability` |
| `jive-connector-*` | A **connector**: connects an organization to one outside system and implements one or more resource providers | `jive-connector-cloudflare` |
| `jive-agentic-workflow-*` | A **workflow** | `jive-agentic-workflow-skill-refinement` |

Everything after the prefix is the package's own name. Jive reads nothing more from it: `jive-abstract-app-expo` and
`jive-abstract-app-github-pages` are two abstractions, and neither is a kind of some `jive-abstract-app`. What a
package extends is its dependency on that abstraction, in its `package.json`.

The 14 legacy pre-rename `jive-connector-<kind>-<vendor>` and `jive-abstract-connector-<kind>` packages are retired and
have zero active code dependents (3 legacy GitHub repositories deleted); npm unpublish is tracked in
[jive-sh/jive-abstract-connector#1](https://github.com/jive-sh/jive-abstract-connector/issues/1).

## How the CLI finds packages by name

- `jive pkg create <kind words…>` (alias `jive create`) makes a package from the abstraction named `jive-abstract-`
  followed by the words joined with hyphens: `jive pkg create app expo` scaffolds a package extending
  `jive-abstract-app-expo`. **Built** in jive
  [0.11.0](https://github.com/jive-sh/jive/commit/bb3bdbb64591c4df5ac887e89c531f0fbea5fa6b)
  ([name rule in 0.50.0](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/abstracts/new-package.ts#L19-L26)).
- `jive org <organization> on <provider>.<resource-type> <action>` runs a resource action against the connector the
  organization configured for that provider
  ([source](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L626-L732),
  [CLI](/cli/#connecting-accounts-and-running-actions), [Connectors](/resources/providers/)).
  (`jive provision` was removed in `@jive-sh/jive`
  [0.36.0](https://github.com/jive-sh/jive/commit/36c72b202385b5c6b06f78694d82dd89d9785e62); cross-resource setup runs
  during organization deploy, [Provisioning](/resources/provision/).)

## An abstraction's CLI drops "abstract"

**Built.** An abstraction ships a CLI named without "abstract", which an extending package's hooks call:
`jive-abstract-library` ships `jive-library`, so a library's build hook is `jive-library cicd build`. The command is
its [`src/entrypoints/jive-library.ts`](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/entrypoints/jive-library.ts),
since each file there becomes
[one command named after the file](https://github.com/jive-sh/jive-abstract-library/blob/94e609ce9c2c34a4a7d9ab9f7193fe25708d771c/src/internal/common/constants.ts#L4-L5).
