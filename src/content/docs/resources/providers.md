---
title: Resource providers
description: Connector contracts, provider resource types, and their implementations.
---

A provider is a kind of outside system an organization uses. Its connector supplies resources such as repositories,
packages or sites. A workflow declares resources by provider and type, and the organization binds those declarations
to resources of its connectors. The resource-binding implementation is being reviewed; it is not deployed yet.

## Package conventions

Alex set these names on November 30, 2026. They replace the older resource-connector names and the proposed
resource-provider rename.

| Layer | Package | Defines |
| --- | --- | --- |
| Shared abstract | jive-abstract-connector | Connections, grants, credential handling and the Convex component shape |
| Provider abstract | jive-abstract-connector-git-host | Resource types and each type's CRUD contract |
| Implementation | jive-connector-git-host-github | Browser connect code and the component that calls GitHub |

jive-abstract-resource remains the component build and contract-checking library. The shared connector abstract is a
library; each provider abstract supplies its own CLI for scaffolding, building, auditing and publishing implementations.

## Providers and resource types

| Provider | Resource types | Implementation |
| --- | --- | --- |
| git-host | organization, repository | jive-connector-git-host-github |
| package-registry | organization, package | jive-connector-package-registry-npm |
| static-site-host | site | jive-connector-static-site-host-github-pages |
| domain-host | zone, record | No implementation in this change |
| backend-host | Convex server | jive-connector-backend-host-convex |
| task-board | board, task | jive-connector-task-board-jira |

The shared abstract and package-registry provider abstract are published at 0.5.0. The other five provider abstracts
and the implementations are under review and have not completed release. Jira operations remain read only. Existing organizations must reuse their
configured managed Convex target, exactly one per organization; deployment must not provision a replacement target.

## Connections and calls

Connect code runs in the extension or app and returns a one-time result for the component to exchange. The component
stores the resulting credential sealed. The installing server derives the caller's organization and holder from its
own authenticated records. Each operation checks organization ownership, connection reach and resource permission
before the system's code receives the opened credential. Neither a client nor a job receives the connection token.

Every resource type defines create, get, list, update and remove, plus any declared operations. IDs are parsed before
use; rename destinations and secondary resource arguments require their own grants. A grant can pin the provider's
immutable resource ID. An implementation that cannot safely honor a pin must refuse that operation.

A pipeline exchanges its OIDC identity through the server for the credential its step is permitted to use. Where a
provider cannot issue a sufficiently narrow credential, the component performs the permitted operation instead.
See [Credentials in pipelines](/resources/credentials/), [Connecting an account](/resources/connect/) and
[Provisioning](/resources/provision/).

## Migration status

The three old resource-connector repositories are retired. Their npm versions are deprecated but remain available for
existing installs. The deployed server still uses the old npm component's interface. Its replacement requires a reviewed
server migration, including persisted implementation names; changing a package import alone is not sufficient.
