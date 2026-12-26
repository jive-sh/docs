---
title: Server functions
description: The public functions of @jive-sh/server, the Convex deployment that holds Jive's data and credentials.
---

`@jive-sh/server` is a Convex deployment at `https://api.jive.sh`. A caller reaches each function over Convex's HTTP
API (`POST /api/action`, `/api/query` or `/api/mutation` with `{ "path": "<module>:<function>", "args": … }`), or
with `ConvexHttpClient` and the typed `api` from `@jive-sh/server-client`.

All links are to `jive-sh/server` at
[371b2da](https://github.com/jive-sh/server/tree/371b2dadf7ba5898fe86bb914c490075f4589bd3/convex).

## Built

| Function | Does |
| --- | --- |
| `auth:registrationOptions`, `auth:register` | Creates an account and its passkey, and opens its first session. Makes the account's SSH key. |
| `auth:signInOptions`, `auth:signIn` | Signs a person in with a passkey; can also approve a program's sign-in request |
| `auth:addPasskeyOptions`, `auth:addPasskey` | Adds another passkey to the account |
| `signInRequests:open`, `describe`, `claim`, `addCaller`, and `POST /sign-in-requests` | Signs a program in; a machine's request is signed with the machine's key ([Sessions](/server/sessions/)) |
| `pipelineSessions:signIn` | Signs a deploy job in with its GitHub ID token |
| `connectorCredentials:issue` | Hands a deploy job the connector credentials it may hold, such as `NPM_TOKEN` ([Credentials for pipelines](/resources/credentials/)) |
| `sessions:signOut` | Revokes the session |
| `organizations:accessToken` | Issues a short-lived signed token naming the caller's account, organization, and role for calling that organization's Convex server (`jive-abstract-organization`) |
| `accounts:me` | The signed-in account and its passkeys |
| `approvalDevices:enable`, `disable`, `list` | Phone approval |
| `ssh:publicKey` | The account's OpenSSH public key |
| `ssh:sign` | Signs bytes with the account's SSH key, for git commit signing and SSH logins alike |
| `provision` | Makes sure a resource exists, for a deploy job or for the person who owns the organization ([Provisioning](/resources/provision/)) |
| `packages:provision` | The older form of `provision`, for npm packages |

**Decided** (Alex, 2026-11-01): "There's just an ssh sign request. You don't create keys. You can fetch the public key
or sign". Jive makes each account's key at sign-up and rotates it.

Native Jive app sessions (`0.11.0+`) also report `passkeyProviderEnabled` to `@jive-sh/server` so web clients
(`jive.sh`) can reactively check whether at least one of the user's devices has Jive enabled as an OS Passkey Provider
([Sessions](/server/sessions/#native-passkey-provider-readiness)).

Central-server organization passkey APIs (`signingPasskey:*`, `accountKeys.orgKeychain`, and `POST /org-passkey/npm`)
have been retired ([jive-sh/server#7](https://github.com/jive-sh/server/pull/7)). Organization P-256 passkeys and Ed25519
SSH keys now live on each organization's own Convex server (`jive-abstract-organization@0.33.0`, `keys:*`), authenticated
via `organizations:accessToken` for people/app/daemon, `workerOf` for scoped workers, and an internal Convex
`FunctionHandle` (`keys:signPasskeyInternal`) for connector signing.

## Decided, not built

| Function | Does | Page |
| --- | --- | --- |
| Session minting for compute | Hands an agent workflow a session | [Sessions](/server/sessions/) |
