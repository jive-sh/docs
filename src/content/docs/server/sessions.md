---
title: Sessions
description: Every Jive call takes a session token; there are three ways to get one, and each organization's server accepts tokens derived from them.
---

Every call to the Jive server takes a session token and nothing else. Signing in is how a caller gets one.

**Decided** (Alex, 2026-11-01): "a session should only be obtainable via human passkey, cicd oidc token exchange, or
jive mints a token and hands it off to a compute provider running an agent workflow. So three methods and only 2 of
them are available via cli".

| Method | Who | CLI | Status |
| --- | --- | --- | --- |
| Passkey | A person, in the browser at jive.sh, or approving a program's sign-in request | `jive login` | Built |
| CI/CD OIDC exchange | A deploy job, trading its GitHub Actions ID token: with `@jive-sh/server` ([Signing a pipeline in](#signing-a-pipeline-in)), or with its organization's server ([Organization CI sessions](#organization-ci-sessions)) | `jive user login --cicd` (central server); `jive login --ci` (org server, on `main`) | Built |
| Minted by Jive | A compute worker running an agent workflow | none | Built on each organization's server ([Compute worker sessions](#compute-worker-sessions)); `@jive-sh/server` mints none |

An organization's server never sees a Jive session token. It accepts only tokens made for it, each with its own prefix:

| Token | Held by | Made by | Checked against |
| --- | --- | --- | --- |
| `jive_org_…` | A person's device | The device, from its own Jive session token | The hash [session sync](#session-sync) pushed |
| `jive_org_ci.…` | One GitHub Actions job | The organization's `POST /ci/session` | Its own signature, with no database read |
| `jive_org_compute.…` | One compute worker | The organization's launcher, when it starts the worker | The worker's live launch |

## Signing a program in with a passkey

**Built** (jive 0.13, `@jive-sh/server` 0.13). On a person's machine only `jive-daemon` signs in. `jive login`, any
`jive` command that needs a session, and any program that runs one of them ask the daemon on its socket, so programs
asking at the same time share one request and the person gets one prompt. *(Browser extension automation was dropped
for v1 and `jive-sh/extension` is marked for deletion.)*

1. The daemon reads which program asked from the socket's peer process and its parents. It keeps only program names
   ([caller-chain](https://github.com/jive-sh/jive/blob/b3a76b58034bcaf158ff1ea4284ed2fd57dc1f75/src/modules/caller-chain/program-names.ts#L1-L28)), never command lines.
2. When no request is waiting, the daemon opens one at `POST /sign-in-requests`
   ([http.ts](https://github.com/jive-sh/server/blob/5f587db973bbda948148b03f0f11ae73dc5eb1cc/convex/http.ts#L33-L52)). The request names the machine by its key, an ECDSA P-256 key the
   daemon created, and by the name its operating system gives it. It is signed with that key and names the programs.
   The server records the address the request came from.
   - When a request is already waiting, the program is added to it instead (`signInRequests:addCaller`).
3. The person opens `https://jive.sh/login?request=<id>` and signs in with their passkey. There is no code to compare.
   - The page and the phone show the programs, the machine's nickname, its key name, whether the account trusts it,
     roughly where the request came from, and the address.
   - **Trust this machine** marks the machine trusted under a nickname, which starts as its OS name. Trust is only a
     label: every sign-in still needs the passkey. Its job is to make a fake machine stand out, so a trusted machine
     shows ✓ and an untrusted one ⚠, in words as well as color, and the phone titles an untrusted machine's request
     "⚠ Sign in from an untrusted machine?".
   - The **key name** is three words from the SHA-256 of the machine's public key, so a machine copying a trusted
     machine's nickname still shows another key name. Trust follows the whole key.
   - The **location** comes from the server looking the address up at [ipinfo.is](https://ipinfo.is/), whose privacy
     policy says "Lookup queries are not stored or logged". Only the address is sent, private addresses are skipped,
     and only the city, region, country and coordinates to a tenth of a degree are kept
     ([ipLocation.ts](https://github.com/jive-sh/server/blob/37139d3d218fc6b8ed68ebe5177355e57ac1ed35/convex/model/ipLocation.ts#L1-L12)).
4. The daemon calls `signInRequests:claim`, signing each claim with the machine's key, until it answers with the
   machine's own session token ([machineKeys.ts](https://github.com/jive-sh/server/blob/5f587db973bbda948148b03f0f11ae73dc5eb1cc/convex/model/machineKeys.ts#L1-L33)). Someone holding only
   the claim secret gets nothing.

**Built** (jive 0.13.2): the machine's key lives in hardware where the machine has it, so it can sign but can never be
read out, even by the daemon: the Secure Enclave on a Mac, through a Swift helper jive ships, and the TPM on Linux,
through `tpm2-tools`. Elsewhere it is `~/.jive/machine-key.json`, readable by its owner only.

`signInRequests:open`, which takes no machine, stays for the Jive app and for jive 0.12 and older. A request from old
jive can't say which machine it comes from, and Convex gives a plain action no address, so its phone notification is
titled "⚠ Sign in from an unknown machine?". The notification says when that machine last signed in and to run
`jive upgrade` there, and the approval page shows the same warning.

**Built:** with phone approval enabled, step 3 can happen on the person's phone instead. The request is pushed to
the Jive app, with a notification naming the programs, the machine, its trust and the address. Approving it there with
the passkey grants the program its session
([approvalDevices.ts](https://github.com/jive-sh/server/blob/371b2dadf7ba5898fe86bb914c490075f4589bd3/convex/approvalDevices.ts#L9-L21)).
Not yet tested on a real phone.

## Native passkey provider readiness

**Decided / rolling out** (`jive-sh/app` `0.11.0+`, `@jive-sh/server`). For v1 connector passkey setup
([Organization passkey setup](/resources/connect/#organization-passkey-setup-v1)), the Jive app acts as a native OS
Passkey Provider (Android 14+ `CredentialProviderService`, iOS 17+ and macOS 14+ `ASCredentialProviderViewController`).

- On native devices, the app queries the OS passkey provider state live
  (`CredentialManager.isEnabledCredentialProviderService` on Android; `ASCredentialIdentityStore` on Apple platforms)
  and gates the connector's 2FA deep link behind a blocking Step 1 Settings button until Jive is enabled.
- Each native session reports `passkeyProviderEnabled` to `@jive-sh/server`. **Built** on the server:
  `sessions:reportPasskeyProvider` records it and `sessions:passkeyProviders` lists the account's devices that report it
  ([sessions.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessions.ts#L36-L108)).
- Desktop and mobile web sessions (`jive.sh`) subscribe reactively to whether at least one of the user's devices has
  Jive enabled, enabling same-device or cross-device WebAuthn QR passkey registration without localhost probes,
  Universal Link hacks, or a browser extension.

## Signing a pipeline in

**Built**
([pipelineSessions.ts](https://github.com/jive-sh/server/blob/371b2dadf7ba5898fe86bb914c490075f4589bd3/convex/pipelineSessions.ts#L10-L29)).
The deploy job asks GitHub for an ID token with audience `https://api.jive.sh` and calls `pipelineSessions:signIn`
with it. The server checks the token and the job's claims: `pipeline.yml`, a push or a manual run, a deploy
environment, a GitHub-hosted runner. It also checks that the repository is registered, or owned by the GitHub account
an organization is bound to; such a repository joins that organization on its first sign-in
([pipelineSessions.ts](https://github.com/jive-sh/server/blob/1650e7239e72afbc868f8f3516726c46d7ab6e80/convex/model/pipelineSessions.ts)). It then
answers with a one-hour session bound to that repository. The session keeps the job's `ref`, whether it is protected,
its event and its `job_workflow_ref`, and each call decides from them: `provision` needs a protected branch for an npm
package, and the shared pipeline's deploy job on `main` for a Convex server. A
connector's credential needs the shared pipeline's deploy job on `main` ([Credentials for pipelines](/resources/credentials/)).

This session works only on `@jive-sh/server`. A job calling its organization's own server gets an
[organization CI session](#organization-ci-sessions) there instead.

## Session sync

**Built** (`@jive-sh/server` 0.75.0+; required by `jive-abstract-organization` 0.83.0+). `@jive-sh/server` owns every
session and passkey, and pushes each change to every organization the account is a member of. Each organization keeps
a copy and checks its members' tokens against it, with no call back to `@jive-sh/server`.

**The token a device sends.** A device derives its token for an organization from its own Jive session token, with
`deriveOrgSessionToken` from `@jive-sh/server-client`
([client-exports.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/client-exports.ts#L130-L176)):

1. `orgMaster = HMAC-SHA256(key = sessionToken, data = "jive-org-master-v1")`
2. `orgToken = "jive_org_" + base64url(HMAC-SHA256(key = orgMaster, data = "jive-org-session-v1:" + organization))`

`@jive-sh/server` stores `orgMaster` sealed, beside the session token's SHA-256, and sends each organization only
`SHA-256(orgToken)`. So an
organization can't recover the Jive session token or use the token anywhere else: not on `@jive-sh/server`, and not on
another organization.

**The push.** `@jive-sh/server` posts each message to the organization's `POST /jive/session-sync`, on its HTTP
Actions origin, in strict order by `seq`
([sessionSync.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessionSync.ts#L541-L693)):

- The body is `{ organization, seq, sentAt, event }`, at most 2 MiB.
- `x-jive-sync-timestamp` carries the send time, and `x-jive-sync-signature` carries
  `v1=<hex HMAC-SHA256(secret, "<timestamp>.<body>")>`. The organization refuses a signature more than 5 minutes off.
- The secret (`jive_sync_…`) is made on the organization's deploy: the deploy job calls
  `organizationHandoff:claimSessionSyncSetup`, which mints it, and stores it on the organization's server as
  `JIVE_SESSION_SYNC_SECRET`. `organizationHandoff:markDeployed` then starts the first snapshot.
- A failed push is retried with backoff of up to a minute, and nothing behind it is sent first.

| `event.kind` | Carries | Sent when |
| --- | --- | --- |
| `upsert` | One session | A session opens, is renewed (at most every 6 hours), or its account joins the organization |
| `revoke` | `sessionId`, `revokedAt` | A session ends while the account keeps another |
| `revokeAccount` | `accountId`, `revokedAt` | The account's last session ends, or the account leaves the organization |
| `snapshot` | Up to 250 sessions; the rest follow as `upsert`s | Session sync is first set up |
| `syncPasskeys` | `accountId`, `passkeys` | A passkey is added or removed |
| `heartbeat` | Nothing | Nothing else was sent for 2 minutes |

A session carries `sessionId`, `accountId`, `orgTokenHash`, `expiresAt` and `passkeys`, and `deviceId` and
`deviceName` when the session is on a linked device. `deviceName` is the device's nickname, or else its OS name
(`@jive-sh/server` 0.89.0+). Each passkey carries only its public `credentialId` and `publicKey` (0.83.0+). No message
carries a role, a permission or a session token: the organization refuses one that does
([http.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/http.ts#L96-L164)).

**What the organization keeps**
([tables.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/tables.ts#L21-L63)):

| Table | Holds |
| --- | --- |
| `syncedSessions` | Each session's `sessionId`, `accountId`, `orgTokenHash`, `deviceId`, `deviceName`, `expiresAt` |
| `revokedSyncedSessions` | Sessions that ended |
| `sessionSyncState` | When the last message arrived, and the last `seq` applied |
| `syncedPasskeys` | Each member's public passkeys, which `twoFactor:approve` checks assertions against ([Organizations](/organizations/)) |

The organization looks a token up by its hash. It refuses the token when it has no such session, when the session
expired or ended, or when no message has arrived for 5 minutes, so an organization that loses contact with
`@jive-sh/server` fails closed
([auth.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/auth.ts#L50-L119)).
What a member may do comes from the organization's own teams, never from the session.

## Organization CI sessions

**Built** (`jive-abstract-organization` 0.112.0+). A GitHub Actions job exchanges its ID token for a session on its
organization's server once, then sends that session as `sessionToken` to the organization's `connectors:discover`,
`connectors:on`, `connectors:call` and `connectors:issue`
([ci-gate/http.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/ci-gate/http.ts#L117-L213)).

1. The job asks GitHub for an ID token with audience `jive-organization:<organization>`.
2. It posts `{}` to `POST <organization HTTP origin>/ci/session` with `Authorization: Bearer <ID token>`.
3. The organization checks the token against GitHub's published keys, then lets in only a job of a repository its
   GitHub owner owns, running `.github/workflows/pipeline.yml` from Jive's shared pipeline at `jive-sh/jive`'s `main`,
   on a GitHub-hosted runner, with a token issued under an hour ago ([The CI gate](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#the-ci-gate)).
4. It answers `{ "status": "authenticated", "sessionToken": "jive_org_ci.<payload>.<signature>", "expiresAt", "kind", "holder" }`.

| `kind` | Job | Acts as |
| --- | --- | --- |
| `job` | A deploy job: a push or manual run on `refs/heads/main`, in a GitHub Actions environment | `repository:<GitHub repository id>` |
| `ci-job` | Any other job of the shared pipeline: a push or manual run on a branch, or a same-repository `pull_request` run | `ci-job:<GitHub repository id>`, which never reaches a deploy job's grants |

The session is stateless: its payload names the organization, the repository and its owner by GitHub's immutable ids,
the workflow, the ref, the event and the environment, signed with HMAC-SHA256 under the organization's session sync
secret. It lasts until the earliest of an hour from now, the ID token's expiry, and an hour after the ID token was
issued. The organization checks each use with no database read, and checks again that the repository's owner is still
the organization's GitHub owner
([ci-session.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/ci-session.ts#L119-L282)).

A request without a valid ID token gets HTTP 401, a job the gate refuses gets 403, a body that is neither empty nor
`{}` gets 400,
and an organization with no session sync secret gets 503. Each refusal is `{ "status": "refused", "reason" }`.

## Compute worker sessions

**Built.** A workflow step that needs a machine runs on a compute worker. The compute provider,
[`jive-resource-provider-compute`](https://github.com/jive-sh/jive-resource-provider-compute/blob/bad39377203c6b7dd590be69a58a030f4fbb3e2d/README.md),
defines workers and the filesystems they share.
[`jive-connector-digitalocean`](https://github.com/jive-sh/jive-connector-digitalocean/blob/7cbed95897a7be6ec2febc87a854ba38dc2e3605/README.md)
implements it: each worker is a container on a droplet of its own, and each filesystem is a DigitalOcean network file
share. The organization's launcher, from `@jive-sh/workflow-platform`, starts the worker and hands it a session for
that one launch ([integration.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/compute/integration.ts#L25-L63)).

- **The token** is `jive_org_compute.<base64url([worker, workflow])>.<signature>`. The signature is HMAC-SHA256 under
  the organization's session sync secret over the organization, the worker, the workflow and the launch's deadline
  ([crypto.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/crypto.ts#L101-L120)).
- **Each use is checked against the live launch.** The organization finds the worker's live launch for that workflow,
  checks that it belongs to this organization, derives the token again from it and compares hashes. When the launch
  ends or passes its deadline, the token stops working at once
  ([worker.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/worker.ts#L10-L51)).
- **The worker sends it** as `sessionToken` to the organization's worker functions, or in `x-jive-session-token` or an
  `Authorization: Bearer` header to its worker HTTP routes. It may take and finish its workflow's steps and call only the
  resources the run declares. It may sign passkey assertions only for the relying parties its workflow lists in
  `workerPasskeyRpIds`, may not use the organization's SSH key, and may not submit feedback
  ([Worker access](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#worker-access)).

This replaces the organization-signed worker tokens of `jive-abstract-organization` 0.82.0 and older (`/worker/token`
and `workerOf`), removed in 0.83.0
([5c20030](https://github.com/jive-sh/jive-abstract-organization/commit/5c200305b736aa82ab783d2adaf1acb478a0155a)).
