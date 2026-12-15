---
title: Server functions
description: The public functions of @jive-sh/server, the Convex deployment that holds Jive's data and credentials.
---

`@jive-sh/server` is a Convex deployment at `https://api.jive.sh`. A caller reaches each function over Convex's HTTP
API (`POST /api/action`, `/api/query` or `/api/mutation` with `{ "path": "<module>:<function>", "args": … }`), or
with `ConvexHttpClient` and the typed `api` from `@jive-sh/server-client`.

The table describes the central server at
[371b2da](https://github.com/jive-sh/server/tree/371b2dadf7ba5898fe86bb914c490075f4589bd3/convex).

## Built

| Function | Does |
| --- | --- |
| `auth:registrationOptions`, `auth:register` | Creates an account and its passkey, and opens its first session. Legacy versions also create an account SSH key. |
| `auth:signInOptions`, `auth:signIn` | Signs a person in with a passkey; can also approve a program's sign-in request |
| `auth:addPasskeyOptions`, `auth:addPasskey` | Adds another passkey to the account |
| `signInRequests:open`, `describe`, `claim`, `addCaller`, and `POST /sign-in-requests` | Signs a program in; a machine's request is signed with the machine's key ([Sessions](/server/sessions/)) |
| `pipelineSessions:signIn` | Signs a deploy job in with its GitHub ID token |
| `connectorCredentials:issue` | Hands a deploy job the connector credentials it may hold, such as `NPM_TOKEN` ([Credentials for pipelines](/resources/credentials/)) |
| `sessions:signOut` | Revokes the session |
| `accounts:me` | The signed-in account and its passkeys |
| `approvalDevices:enable`, `disable`, `list` | Phone approval |
| `ssh:publicKey` | Legacy account public key |
| `ssh:sign` | Legacy account signing for commits and SSH logins |
| `provision` | Makes sure a resource exists, for a deploy job or for the person who owns the organization ([Provisioning](/resources/provision/)) |
| `packages:provision` | The older form of `provision`, for npm packages |

**Pending organization Git access.** In CLI v2, the organization owns the SSH key and provides signing.
Personal accounts have no SSH key. The account functions above describe legacy clients only. See
[organization SSH keys](/cli/#organization-ssh-keys) and [direct SSH and file signing](/cli/#ssh-and-file-signing-outside-git)
before changing any existing setup.

The npm connection functions (`connections:completeNpmConnection`, `npmSessions:*`, `signingPasskey:*`) belong to the
npm publishing work in a separate project and aren't covered here. None of them hands a person's session the
organization's npm token.

## Decided, not built

| Function | Does | Page |
| --- | --- | --- |
| Session minting for compute | Hands an agent workflow a session | [Sessions](/server/sessions/) |
