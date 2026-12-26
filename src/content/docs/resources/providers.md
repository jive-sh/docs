---
title: Connectors
description: Connector contracts, the resource types a provider offers, and the connectors that implement them.
---

A provider is a kind of outside system an organization uses. Its connector supplies resources such as repositories,
packages or sites. A workflow declares resources by provider and type, and the organization binds those declarations
to resources of its connectors. The resource-binding implementation is being reviewed; it is not deployed yet.

## Packages

Connector packages follow the [package name](/packages/names/) conventions: abstractions are `jive-abstract-*`,
resource providers are `jive-resource-provider-*` (extending `jive-abstract-resource-provider`), and connectors are
`jive-connector-*`. Each package declares what it extends as a dependency in its `package.json`.

| Layer | Package | Defines |
| --- | --- | --- |
| Provider abstract | jive-abstract-resource-provider | Shared provider DSL, wire validators, contract checks, manifest schema and the `jive-resource-provider` CLI |
| Resource provider | jive-resource-provider-git-host | Resource types and each type's CRUD contract (extends `jive-abstract-resource-provider`) |
| Connector abstract | jive-abstract-connector | Connections, grants, credential handling, the Convex component shape and the `jive-connector` CLI |
| Implementation | jive-connector-github | The Convex component that calls GitHub (extends `jive-abstract-connector`; browser extension page-flow automation was dropped for v1) |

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
(`keys:*`), wiring an internal Convex `FunctionHandle` (`keys:signPasskeyInternal`) into mounted connectors such as
`jive-connector-npm` for in-process 2FA signing (central-server org passkey APIs were retired in
[jive-sh/server#7](https://github.com/jive-sh/server/pull/7)). The organization's server verifies the caller's account,
organization, and role from a short-lived `organizations:accessToken` signed by Jive's main server (or `workerOf` for
compute workers). Each operation checks organization ownership, connection reach, and resource permission before the
system's code receives the opened credential. Neither a client nor a job receives the connection token.

Every resource type defines create, get, list, update and remove, plus any declared operations. IDs are parsed before
use; rename destinations and secondary resource arguments require their own grants. A grant can pin the provider's
immutable resource ID. An implementation that cannot safely honor a pin must refuse that operation.

A pipeline exchanges its OIDC identity with the organization's server (Jive's main server today) for the credential
its step is permitted to use. Where a provider cannot issue a sufficiently narrow credential, the component performs
the permitted operation instead. See [Credentials in pipelines](/resources/credentials/), [Connecting an account](/resources/connect/) and
[Provisioning](/resources/provision/).
