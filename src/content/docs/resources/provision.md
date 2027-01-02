---
title: Provisioning
description: Setting up wired resources on organization deploy, and making sure a resource exists from a deploy job or terminal.
---

In the architecture decided on 2026-12-26, cross-resource setup—such as creating a package on a registry and
registering trusted publishing for its repository—runs when the **organization deploys**, via the resource type's
`setup` operation on the bound connector. The earlier `jive provision` CLI command was removed in `@jive-sh/jive`
[0.36.0](https://github.com/jive-sh/jive/commit/36c72b202385b5c6b06f78694d82dd89d9785e62) in favor of organization
deploy-time `setup` and `jive org <organization> on` ([CLI](/cli/#connecting-accounts-and-running-actions)).

## Organization-side wiring and `setup` on deploy

**Decided** (Alex, 2026-12-26); **built** for resources declared under `jive.organization.namedResources` via
`connectors:runDeploySetup` (`jive-abstract-organization` `0.35.0+`,
[Organization-side resource wiring](/resources/providers/#organization-side-resource-wiring-and-setup)):

1. **Repositories declare only generic resources.** A repository lists the generic resources it deploys to or uses in
   `package.json`—by `<resource-provider>` and resource type, with no connector names, no account IDs, and no CI
   manifest `selectors`.
2. **Organizations wire resources to connectors.** An organization (`jive-abstract-organization`) declares its
   repositories and workflows and wires each declared resource to a specific installed connector and account
   (`<connector>.<id>`), falling back to the organization's default connector for that `<resource-provider>` when no
   explicit binding is configured.
3. **Resource types define `setup` for wired references.** A resource type can define a `setup` operation that takes
   another resource reference. When the organization deploys, it runs `setup` on the bound connector for each wired
   resource. For example, wiring a `package-registry.package` resource to a `git-host.repository` resource calls
   `setup` on the bound `package-registry` connector at organization deploy time—creating the package and registering
   trusted publishing before package CI runs, rather than during package CI.
4. **Abstractions stay registry- and vendor-independent.** Package abstractions such as `jive-abstract-library` contain
   no registry-specific provisioning code or hardcoded npm assumptions; they speak only to `package-registry.package`
   through `@jive-sh/jive`.

See [Connectors](/resources/providers/#organization-boundary-current-implementation-vs-target) for
`jive-abstract-organization`'s strict target boundary and the shipped modules marked as legacy deviations.

## Legacy CLI (`jive provision`, removed)

**Removed** in `@jive-sh/jive`
[0.36.0](https://github.com/jive-sh/jive/commit/36c72b202385b5c6b06f78694d82dd89d9785e62). Earlier CLI releases shipped
`jive provision <kind> <name>` (with `jive user login --cicd` in deploy jobs or `jive-daemon` locally) to call
`@jive-sh/server`'s `provision` action for `connector-package-registry` and `convex-deployment`. Replaced by
organization deploy-time `setup` (`connectors:runDeploySetup`) and `jive org <organization> on`
([CLI](/cli/#removed-commands)).

## The server call

**Current implementation vs target:**

- **Target (Decided, 2026-12-26; built for `namedResources` in `jive-abstract-organization` `0.35.0+`):** Cross-resource
  provisioning and wiring run on the organization's own Convex server when the organization deploys. The organization
  resolves each wired resource to its bound `<connector>.<id>` (or the organization's default connector for that
  `<resource-provider>`) and invokes the resource type's `setup` operation on that connector with the referenced
  resource (for example, `package-registry.package` wired to `git-host.repository`). Repositories never select a
  connector or run provider-specific package setup during package CI.
- **Legacy central-server endpoints (`@jive-sh/server`):** `@jive-sh/server` still exposes the
  [`provision` action](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/provision.ts#L11-L33)
  (`{ sessionToken, kind, instance, pipeline? }`, for `connector-package-registry` and `convex-deployment`). It is the
  module's default export, so call it as `provision` over the HTTP API and as `api.provision.default` from the typed
  client. The separate, older
  [`packages:provision`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/packages.ts#L12)
  handles npm packages only
  ([Server functions](/server/functions/#connector-calls-still-on-the-central-server)).
- **Removed CI-time route:** `app/connectors/npm-provision.ts` and `/ci/package-registry/provision` were removed from
  `jive-abstract-organization` in `0.63.0`
  ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).
