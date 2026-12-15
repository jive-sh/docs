---
title: Connectors
description: Connector contracts, the resource types a provider offers, and the connectors that implement them.
---

A provider is a kind of outside system an organization uses. Its connector supplies resources such as repositories,
packages or sites. A workflow declares resources by provider and type, and the organization binds those declarations
to resources of its connectors. Availability depends on the organization's deployed version.

## Packages

Connector packages follow the [package name](/packages/names/) conventions: abstractions are `jive-abstract-*` and
connectors are `jive-connector-*`. Each package declares what it extends as a dependency in its `package.json`.

| Layer | Package | Defines |
| --- | --- | --- |
| Shared abstract | jive-abstract-connector | Connections, grants, credential handling and the Convex component shape |
| Provider abstract | jive-abstract-resource-provider-git-host | Resource types and each type's CRUD contract |
| Implementation | jive-connector-github | Browser connect code and the component that calls GitHub |

The Git host provider is a library. The shared connector abstract supplies the `jive-connector` CLI for
building, auditing and publishing implementations.

## Providers and resource types

| Provider | Resource types | Implementation |
| --- | --- | --- |
| git-host | organization, repository | jive-connector-github |
| package-registry | organization, package | jive-connector-package-registry-npm |
| static-site-host | site | jive-connector-static-site-host-github-pages |
| domain-host | zone, record | No implementation in this change |
| backend-host | Convex server | jive-connector-backend-host-convex |
| task-board | board, task | jive-connector-task-board-jira |

Jira operations remain read only.
Existing organizations reuse their configured managed Convex target. Deployment must leave that target in place.

## Git host connections

**CLI v2 preview, pending organization Git access.** A Git host connection identifies a connected account.
The CLI uses the Git host resource provider for the repository's identity, the authorized SSH remote and the
commit name and email for that connection. For GitHub, `jive-connector-github` implements the provider.
Several connections can supply different authors. The proposed GitHub implementation reads the connected
account's public name and email. If either is missing, the CLI cannot configure the author for that connection.

During sign-in an owner can authorize registration of the organization's SSH key. Choose the repository
resource and check the SSH option, then confirm the account on the host's approval screen. The connector
checks authentication and signing separately. It adds only missing registrations, titled `Jive - <org>` on
GitHub. Registering the key grants no additional repository permissions.

[GitHub rejects an authentication key already attached to another account or repository](https://docs.github.com/en/authentication/troubleshooting-ssh/error-key-already-in-use).
If registration fails, the account may still be connected. Jive reports which connection cannot use SSH
and leaves the original registration in place. Check the account before retrying.

See [Git in a mixed workspace](/cli/#git-in-a-mixed-workspace) for how the CLI selects connections, and
[organization SSH keys](/cli/#organization-ssh-keys) for how signing access is checked.

## Connections and calls

In the organization template, the connector is a dependency whose Convex component runs on the organization's server.
[How an organization adds a connector](/resources/connect/#how-an-organization-adds-a-connector)
shows the whole flow, with a diagram. After OAuth sign-in, the outside system redirects to the organization's server.
The component swaps the code for tokens. The component stores the resulting credential
sealed in its own tables. The organization's server learns the caller's account, organization and role from a
short-lived token Jive's main server signs. On [older installations](/resources/connect/#what-runs-differently-today), Jive's main server
hosts the connector and reads the caller from its own records. Each operation checks organization ownership, connection reach and resource
permission before the system's code receives the opened credential. Neither a client nor a job receives the
connection token.

Every resource type defines create, get, list, update and remove, plus any declared operations. IDs are parsed before
use; rename destinations and secondary resource arguments require their own grants. A grant can pin the provider's
immutable resource ID. An implementation that cannot safely honor a pin must refuse that operation.

A pipeline presents its OIDC identity to the server that hosts the connector for the credential
its step is permitted to use. Where a provider cannot issue a sufficiently narrow credential, the component performs
the permitted operation instead. See [Credentials in pipelines](/resources/credentials/), [Connecting an account](/resources/connect/) and
[Provisioning](/resources/provision/).
