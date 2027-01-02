---
title: Server functions
description: The public functions of @jive-sh/server, Jive's central Convex server for identity, organizations, memberships and billing.
---

`@jive-sh/server` is Jive's central server. It owns who people are and which organizations exist: accounts, passkeys,
sessions and linked devices, organization creation and memberships, and billing and usage tiers. Everything an
organization does with outside systems belongs to that organization and runs on its own Convex server
([Organizations](/organizations/)): its connectors and their credentials, its keys and signing, its workflows, and the
rules that decide who may use which resource.

**Decided** (Alex, 2026-12-02): "connectors belong to organizations and are installed in that organization's convex.
there should be no connector related data in the main jive convex server."

**Built:** the server keeps that boundary for sessions. What it sends each organization about a session carries the
account, the session and its device, and never a role, a permission or the session token itself
([sessionSync.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessionSync.ts#L36-L45)).
The server still holds some connector data; [Connector calls still on the central server](#connector-calls-still-on-the-central-server)
lists each place the built code differs from the decision.

## Calling the server

A caller reaches each function through Convex's client API at `https://api.jive.sh`: `POST /api/query`,
`/api/mutation` or `/api/action` with `{ "path": "<module>:<function>", "args": … }`, or `ConvexHttpClient` with the
typed `api` from `@jive-sh/server-client`. Every function that acts for someone takes a `sessionToken` argument
([Sessions](/server/sessions/)).

HTTP routes are served from the deployment's HTTP Actions origin, written `<site>` below, not from `api.jive.sh`
([Package index API](/packages/index-api/) says which origin that is today).

All links are to `jive-sh/server` at
[b65f37e](https://github.com/jive-sh/server/tree/b65f37ea060267d5449b874751b0acfdcd597d0b/convex) (0.91.0).

## Built

### Accounts, passkeys and sessions

| Function | Does |
| --- | --- |
| [`auth:registrationOptions`, `auth:register`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/auth.ts#L57-L127) | Creates an account and its passkey, and opens its first session |
| [`auth:signInOptions`, `auth:signIn`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/auth.ts#L129) | Signs a person in with any of the account's passkeys and opens a session |
| [`auth:addPasskeyOptions`, `auth:addPasskey`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/auth.ts#L177) | Adds a passkey, with options from a phone link or from `keychain:authorizeAddPasskey` |
| [`keychain:addPasskeyChallenge`, `keychain:authorizeAddPasskey`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/keychain.ts#L152) | Lets a session add a passkey once an existing passkey answers a challenge |
| [`keychain:phoneLinkChallenge`, `keychain:openPhoneLink`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/keychain.ts#L190) | Opens a link a phone scans to add its own passkey |
| [`keychain:removePasskeyChallenge`, `keychain:removePasskey`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/keychain.ts#L295) | Removes a passkey once another of the account's passkeys answers, and ends the sessions opened with it |
| [`keychain:list`, `keychain:renamePasskey`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/keychain.ts#L372) | Lists or names the account's passkeys |
| [`accounts:me`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/accounts.ts#L25) | The signed-in account, its passkeys, and when the session ends |
| [`accounts:setUsername`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/accounts.ts#L52) | Sets the account's username, unique across Jive |
| [`accounts:gitIdentity`, `accounts:setGitIdentity`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/accounts.ts#L72) | Reads or sets the account's Git commit name and email |
| [`accounts:preferences`, `accounts:setPreferences`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/accounts.ts#L131) | Reads or sets appearance, theme and tab style |
| [`sessions:renew`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessions.ts#L14) | Extends a person's session to 24 hours after foreground use |
| [`sessions:reportPasskeyProvider`, `sessions:passkeyProviders`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessions.ts#L40) | Records, and lists, which of the account's devices have Jive enabled as an OS passkey provider ([Sessions](/server/sessions/#native-passkey-provider-readiness)) |
| [`sessions:signOut`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessions.ts#L114) | Signs out the device that presents the session: every session it holds stops working |

### Signing programs and pipelines in

| Function | Does |
| --- | --- |
| [`POST <site>/sign-in-requests`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L284-L302) | Opens a sign-in request for a machine, signed with the machine's key ([Sessions](/server/sessions/)) |
| [`signInRequests:open`, `describe`, `describeExpired`, `claim`, `addCaller`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/signInRequests.ts#L112) | Signs a program in; `open` is the older form that names no machine |
| [`signInRequests:approveOptions`, `approve`, `refuse`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/signInRequests.ts#L588) | Lets a session admin approve or refuse a request for their account |
| [`pipelineSessions:signIn`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/pipelineSessions.ts#L31) | Signs a deploy job in with its GitHub Actions ID token ([Sessions](/server/sessions/#signing-a-pipeline-in)) |

### Linked devices and machines

| Function | Does |
| --- | --- |
| [`linkedDevices:list`, `history`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/linkedDevices.ts#L148) | The account's devices, and each one's sign-ins and requests |
| [`linkedDevices:rename`, `trust`, `untrust`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/linkedDevices.ts#L238) | Names a device, or marks a computer trusted or untrusted |
| [`linkedDevices:signOut`, `forget`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/linkedDevices.ts#L258) | Signs a device out; a session admin can also sign out or forget another device |
| [`linkedDevices:sessionAdminChallenge`, `turnOnSessionAdmin`, `turnOffSessionAdmin`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/linkedDevices.ts#L267) | Makes a device a session admin after a passkey check on it, or stops it being one |
| [`linkedDevices:turnOnRemoteApproval`, `turnOffRemoteApproval`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/linkedDevices.ts#L338) | Chooses whether a device gets other devices' sign-in requests to approve |
| [`machines:list`, `rename`, `trust`, `untrust`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/machines.ts#L35) | The account's computers, the last to sign in first |
| [`approvalDevices:enable`, `disable`, `list`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/approvalDevices.ts#L32) | Phone approval of sign-in requests |
| [`POST <site>/device-check-in`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L245-L266) | A phone's app or a browser reports which device its session is on |
| [`POST <site>/computer-check-in`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L268-L282) | `jive-daemon` reports which computer its session is on, signed with the machine's key |

### Organizations and memberships

| Function | Does |
| --- | --- |
| [`organizations:create`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizations.ts#L200) | Creates an organization owned by the caller, bound to the GitHub repository that deploys it and to its Convex server, managed by Jive or self-hosted. With `pendingConnectionId` it also commits a starter `jive-abstract-organization` package to that repository. The organization waits for its first deploy. |
| [`organizations:list`, `byUuid`, `convexServerUrl`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizations.ts#L65) | The caller's organizations; an organization's public identity by its immutable UUID; a member's organization server address |
| [`organizations:bindRepository`, `remove`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizations.ts#L323) | Binds an older unbound organization to its repository; removes a self-hosted organization with no repository or connection |
| [`organizationMemberships:list`, `add`, `setRole`, `remove`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizationMemberships.ts#L66) | The organization's users, owners first; an owner adds a user by username, sets a role, or removes a user |
| [`pendingGitHostConnections:options`, `list`, `cancel`, `startSignIn`, `pollSignIn`, `listRepositories`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/pendingGitHostConnections.ts#L56) | Signs a person in to GitHub before an organization exists, so `organizations:create` can pick and write its repository |
| [`organizationHandoff:claimPendingConnection`, `claimSessionSyncSetup`, `claimConvexSelfConnection`, `markDeployed`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizationHandoff.ts#L172) | The new organization's first deploy, as a pipeline session of its repository on `main`: takes the GitHub connection and the session sync secret, then marks the organization deployed, which starts session sync |
| [`GET <site>/internal/org-origin`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L207-L232) | For `@jive-sh/edge` only, with its own token: resolves an organization's UUID to its Convex HTTP origin |

`organizations:connectors`, `connectorGroups`, `workflowCatalog` and `requiredResources` answer members' reads for the
app; `requiredResources` is a compatibility shim for clients older than 0.84.0.

### Session sync to organizations

**Built** (server 0.75.0+). An [internal job](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/sessionSync.ts#L541-L693) sends signed updates to each recipient's `POST /jive/session-sync`.
When a session opens or renews, or a member adds a passkey, the server queues updates only for organizations
with sync enabled among the account's first 512 memberships. See [Session sync](/server/sessions/#session-sync)
for delivery limits and the separate rules for sign-out and passkey removal.

### Billing and usage tiers

| Function | Does |
| --- | --- |
| [`billing:mine`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/billing.ts#L45) | Whether managed organizations need billing details, whether the account may create one now, and its billing status |
| [`billing:payer`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/billing.ts#L71) | Who pays for an organization's server: nobody, Jive, or a named account |
| [`billing:organization`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/billing.ts#L93) | The organization's hosting, active tier, every tier's monthly limits, and, for owners, this month's usage against them |
| [`billing:accessToken`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/billing.ts#L407) | A ten-minute token for Jive's billing organization's server, verified with `GET <site>/.well-known/jwks.json` |
| [`organizations:usage`, `billing`, `billingSnapshot`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizations.ts#L750) | Each managed organization's Convex usage this month, and its projected cost for owners |
| [`POST <site>/billing-status`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L116-L132) | Jive's billing organization reports that an account's billing status changed |

**Built.** Each managed organization has a [usage tier](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/client-exports.ts#L20-L122)
of `free` (the default), `pro` or `scale`. The tier sets monthly limits per deployment on database I/O,
function calls, data egress, and query and mutation compute. Convex enforces the configured
[warning at 80% and shutoff at 100%](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/model/convexUsageLimits.ts#L226-L234).

The [usage period](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/model/organizationBilling.ts#L40-L46)
starts on the first day of each month at **00:00 UTC**. The server rolls over the usage display then.
At two minutes past each hour it refreshes the billing and storage figures. At five minutes past each
hour it checks the configured limits and retries any changes that did not take effect. These
[hourly jobs](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/crons.ts#L17-L24)
do not reset the monthly counters.

The spending cap on Jive's Convex team is separate from these per-deployment limits and follows Convex's own billing
period, not the first of the month. On 2027-01-01, Convex shut off every deployment in the team when the period's spend
reached the cap, although each deployment's monthly counters had just reset; that period ends on 2027-01-26
([incident](https://github.com/jive-sh/workflow-platform/issues/41#issuecomment-8269402533)).

### Package index

| Function | Does |
| --- | --- |
| [`packageIndex:list`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/packageIndex.ts#L54-L58) and [`GET <site>/package-index`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L164-L177) | Public Jive packages on npm, of one kind or every kind, with no session ([Package index API](/packages/index-api/)) |
| [`GET <site>/completion-index`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L153-L162) | Each indexed package's version and typed inputs, for shell completion |
| [`workflows:list`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/workflows.ts#L7) | Compatibility read for older app versions; `packageIndex:list` replaces it |

### Other

| Function | Does |
| --- | --- |
| [`feedback:*`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/feedback.ts#L52) | Posts, comments and votes on Jive's feedback board |
| [`appCrashReports:record`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/appCrashReports.ts#L21) | An Android app attaches a crash diagnostic to its own linked device |

### Connector calls still on the central server

**Built, contrary to the decision above.** The server still installs six connector components
([convex.config.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/convex.config.ts#L1-L53):
npm, GitHub, Jira, Convex, Cloudflare and DigitalOcean) and holds their sealed connections. These calls act through
them, and each is to move to the organization's own server:

| Function | Does |
| --- | --- |
| [`connections:connect`, `connectJira`, `completeNpmConnection`, `connectable`, `disconnect`, `start`, `poll`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/connections.ts#L77) | Connects an organization to npm, GitHub or Jira, and disconnects it |
| [`connectorCredentials:issue`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/connectorCredentials.ts#L27) | Hands a deploy job the connector credentials it may hold, such as `NPM_TOKEN` ([Credentials for pipelines](/resources/credentials/)) |
| [`npmSessions:status`, `markPasskeyRegistered`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/npmSessions.ts#L26) | Whether the organization's npm connection has a token, and whether npm accepted its signing passkey |
| [`computeWorkers:allow`, `run`, `get`, `remove`, `createVolume`, `removeVolume`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/computeWorkers.ts#L14) | Lets an owner or a pipeline of the organization run DigitalOcean workers and filesystems through the organization's compute connection held here, once an owner grants it |
| [`POST <site>/connectors/compute/digitalocean/worker-report`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L81-L114) | A DigitalOcean worker's droplet reports its result once, with its one-time secret |
| [`GET <site>/connectors/oauth/callback`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/http.ts#L134-L151) | Where an outside system's OAuth consent returns |
| [`provision`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/provision.ts#L28) | Makes sure a resource exists, for a deploy job or for an organization's owner ([Provisioning](/resources/provision/)) |
| [`packages:provision`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/packages.ts#L12) | The older form of `provision`, for npm packages |
| [`organizationBuildPlan:authenticatedUrl`, `authenticatedConnections`](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/organizationBuildPlan.ts#L56) | A shared-pipeline job of an organization's repository reads its deployment and workflow connection catalog |

## Removed

| Removed | In | Use instead |
| --- | --- | --- |
| `organizations:accessToken`, the organization token a person's client sent to an organization's server, and the server's worker signing keys | 0.76.0 ([dfd3852](https://github.com/jive-sh/server/commit/dfd3852ced925ed6f45c1f4c421f7ad2be89685b)) | A per-organization token the client derives from its own session, which the organization checks against [session sync](/server/sessions/#session-sync) |
| `ssh:publicKey`, `ssh:sign` and the account's SSH key | 0.71.0 ([a2aea33](https://github.com/jive-sh/server/commit/a2aea33aaba0ec14d2fb4c73f795a86621768610)) | The organization's Ed25519 key on its own server (`keys:sshPublicKey`, `keys:signWithSshKey`) |
| `signingPasskey:*`, `accountKeys.orgKeychain`, `POST /org-passkey/npm` | [jive-sh/server#7](https://github.com/jive-sh/server/pull/7) | The organization's passkeys on its own server (`keys:*`, `jive-abstract-organization@0.33.0+`), and a key of each connector's own (`connectors:signPasskey`) for connector signing |

**Decided** (Alex, 2026-11-01): "There's just an ssh sign request. You don't create keys. You can fetch the public key
or sign". The rule now holds on each organization's server: its deploy makes the keys (`keys:initialize`), and
callers can only read the public half or ask for a signature.

## Decided, not built

| What | Page |
| --- | --- |
| Moving every connector, connection and credential above from `@jive-sh/server` to each organization's own server | [Organizations](/organizations/) |
