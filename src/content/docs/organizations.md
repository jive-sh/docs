---
title: Organizations & Teams
description: Declarative organization IaC in TypeScript, the default admin team, IaC teams vs. database users, declarative 2FA requirements on resource actions, and CI/CD grant synchronization.
---

Every Jive organization runs its own Convex server built with `jive-abstract-organization`, while hiding Convex
completely behind a single Alchemy-style TypeScript entrypoint (`src/index.ts`). Rather than maintaining hand-written
`src/convex/` boilerplate or `convex.json`—or clicking through dashboards to wire up repositories, package registries,
and team roles—you declare your organization's connectors, workflows, resources, resource groups, teams, and 2FA
requirements in `src/index.ts` importing directly from `"jive-abstract-organization"`.

Just as `jive-abstract-library` compiles `src/` into a publishable `dist/` package, `jive-organization cicd build`
compiles `src/index.ts` into the deployable Convex app under `dist/` (`dist/convex.json` and `dist/convex/*.ts`). When a
pull request opens, `jive-organization cicd audit` builds `dist/`, type-checks the generated Convex app, audits Convex
database scans, and validates `organizationDefinition`. When `main` deploys, `jive-organization cicd deploy` builds
`dist/`, pushes `dist/convex/`, and reconciles the declared team grants into the organization's Convex server through
`teams:syncResourceGrants`.

## Declarative organization IaC

Organization IaC follows an **Alchemy-style** composable TypeScript model: you declare `connector` consts (every newly
scaffolded organization predeclares `backendHostConvex` and its `git-host` connector such as `github` so the initial
handoff connects automatically), pass connectors into `resourceProvider` to construct typed resource consts and
`resourceGroup`s, and wire both provider permissions and organization capabilities (`orgPermissions`) onto teams with
`defineTeam` inside `createOrganization`.

### Core primitives

| Primitive | Role |
| --- | --- |
| `createOrganization` | Top-level builder that assembles connectors, workflows, resource providers, resource groups, teams, declarative `twoFactor` rules, and optional runtime capabilities (`maybeWorkers`, `maybeCompute`, `maybeRepositoryAccounts`, `maybeDependencies`, `comments`, `proposals`, `maybeExtensions`) into an `organizationDefinition` |
| `connector` | Declares a connected outside system (e.g. Convex, GitHub, npm, DigitalOcean, Cloudflare) with optional static `componentEnv` overrides; credentials stay sealed in the org's Convex keychain |
| `resourceProvider` | Binds a typed resource provider (such as git hosting or package registry) to a declared `connector` const, exposing resource constructors and typed permission builders |
| `resourceGroup` | Groups related resource consts into a named logical unit so permissions can be granted once across a set of resources |
| `defineTeam` | Declares a named team and attaches provider resource permissions and `orgPermissions` to it |
| `orgPermissions` | Typed organization-level capabilities (such as managing team memberships, approving deployments, or managing connectors and workflows) |
| `require2FA` | Declares resource provider actions that require fresh 2FA approval before executing, configured independently for `human` and `agent` callers |

### Example: `src/index.ts`

```ts
import { Option } from "effect";
import {
  CONNECTOR_SPEC_DEFAULTS,
  ORGANIZATION_DEFAULTS,
  RESOURCE_METADATA_DEFAULTS,
  TEAM_DEFAULTS,
  connector,
  createOrganization,
  defineTeam,
  orgPermissions,
  resourceGroup,
  resourceProvider,
} from "jive-abstract-organization";
import { convexIdentity } from "jive-connector-convex";
import { githubIdentity } from "jive-connector-github";
import { digitalOceanIdentity } from "jive-connector-digitalocean";
import { gitHost } from "jive-resource-provider-git-host";
import { compute } from "jive-resource-provider-compute";
import manifest from "../package.json";

// 1. Declare sealed connectors (credentials live in the org's Convex server, never in source control)
const backendHostConvex = connector({
  ...CONNECTOR_SPEC_DEFAULTS,
  mount: "backendHostConvex",
  identity: convexIdentity,
});
const github = connector({
  ...CONNECTOR_SPEC_DEFAULTS,
  mount: "github",
  identity: githubIdentity,
  componentEnv: { REQUIRE_ACCOUNT_ACTIVATION: "true" },
});
const doCompute = connector({
  ...CONNECTOR_SPEC_DEFAULTS,
  mount: "computeDigitalOcean",
  identity: digitalOceanIdentity,
});

// 2. Wrap resource providers to get typed resource constructors & permission builders
const git = resourceProvider(gitHost);
const computeProvider = resourceProvider(compute);

// 3. Declare resource consts by passing connector consts into resource providers, and group them
const acmeOrg = git.resource(
  "organization",
  { connector: github, id: "acme" },
  { ...RESOURCE_METADATA_DEFAULTS, maybeName: Option.some("acmeOrg") },
);
const webAppRepo = git.resource("repository", { connector: github, id: "acme/web-app" });
const apiRepo = git.on(github).resource("repository", "acme/api");
const coreRepos = resourceGroup("core-repos", [webAppRepo, apiRepo]);

const workerPool = computeProvider.resource("worker", { connector: doCompute, id: "default-pool" });

// 4. Wire provider permissions and organization capabilities onto teams
const engineering = defineTeam({
  ...TEAM_DEFAULTS,
  name: "engineering",
  maybeDescription: Option.some("Read workflows, comment, and read core repositories"),
  permissions: [
    orgPermissions.connectors.read,
    orgPermissions.workflows.read,
    orgPermissions.workflows.comment,
    orgPermissions.keys.read,
    git.permissions.repository.read(coreRepos),
  ],
});

const operators = defineTeam({
  ...TEAM_DEFAULTS,
  name: "operators",
  maybeDescription: Option.some("Operate workflows and run compute workers"),
  permissions: [
    orgPermissions.connectors.read,
    orgPermissions.workflows.read,
    orgPermissions.workflows.manage,
    computeProvider.permissions.worker.run(workerPool),
  ],
});

// 5. Assemble the organization definition (`admin` team is automatically included by default)
export const organizationDefinition = createOrganization({
  ...ORGANIZATION_DEFAULTS,
  name: manifest.jive.organization.name,
  connectors: [backendHostConvex, github, doCompute],
  resources: [acmeOrg, coreRepos, workerPool],
  teams: [engineering, operators],
});

export default organizationDefinition;
```

Organizations that need custom Convex tables, HTTP routes, or module overrides beyond the generated platform can pass
`maybeExtensions` in `createOrganization` pointing at a local directory (for example `src/extensions/`), which
`jive-organization cicd build` merges cleanly into `dist/convex/` without bringing back boilerplate platform files.
Organizations that configure `maybeDependencies` (`OrganizationDependenciesConfig`) can also opt into
`verifyPublicSourceHead` (boolean, default `false`, `jive-abstract-organization` `0.109.0+`).

Notice how values flow directly as TypeScript constants:

- Passing `github` into `git.resource("repository", { connector: github, id: "acme/web-app" })` validates the resource ID format and guarantees the resource is backed by a connector installed in `createOrganization`.
- Passing `coreRepos` into `git.permissions.repository.read(coreRepos)` binds the provider's typed permission directly to the declared resource group rather than repeating raw string identifiers that can drift or typo.
- Adding a repository to `coreRepos` automatically extends every team permission referencing `coreRepos` on the next
  deploy.

## The default `admin` team

Every Jive organization starts with a built-in **`admin`** team by default.

- You do not need to declare `admin` manually in `src/index.ts` for it to exist; it is provisioned as the
  organization's baseline administrative team.
- Members of `admin` hold full organization administration capabilities—including managing team memberships in
  `organizationTeamMemberships`, connecting outside accounts, and overseeing connectors and workflows.
- Custom teams you define with `defineTeam` sit alongside `admin`, letting you follow least privilege for day-to-day
  engineering, operations, and release roles without locking yourself out of bootstrapping the organization.

## IaC vs. database records: teams are code, users are data

Jive draws a strict boundary between **what permissions a team has** and **which humans currently belong to that team**:

| Concern | Where it lives | How it changes |
| --- | --- | --- |
| **Connectors, providers, resources, resource groups, and teams** | **IaC** in `src/index.ts` | Edited in TypeScript, compiled into `dist/convex/`, reviewed in a PR, validated by `jive-organization cicd audit`, and reconciled on deploy |
| **Users and team memberships** | **Database records** in the organization's own Convex server (`organizationTeamMemberships`) | Managed dynamically at runtime (for example, by an `admin` or an onboarding workflow); no PR or redeploy needed |

Specifically:

- **Users are database records, not IaC.** Keeping individual people out of `src/index.ts` means hiring,
  team transfers, on-call rotations, and offboarding do not clutter infrastructure git history or wait on a CI deploy.
- **Each user belongs to `0..N` teams.** Assignments are stored in the `organizationTeamMemberships` table inside the
  organization's own Convex server. A user with zero team memberships has no team-granted resource access; a user in
  multiple teams holds the union of those teams' grants.
- **Zero-credential onboarding and instant revocation.** Because connector credentials stay sealed inside the
  organization's Convex connectors/keychain and callers authenticate only with a short-lived Jive session
  ([Sessions](/server/sessions/)), adding a user to `engineering` in `organizationTeamMemberships` immediately gives them
  every permission wired to `engineering`. Removing that membership revokes access immediately without rotating a single
  token on anyone's laptop.

## Declarative 2FA on resource actions

In addition to controlling *who* can access a resource through teams, an organization can require fresh 2FA approval
before sensitive resource provider actions execute—configured directly in `src/index.ts` via `require2FA(...)` and the
`twoFactor` field on `createOrganization(...)`.

`require2FA` groups protected actions by caller category (`human` vs `agent`) using the same typed resource permission
builders (`provider.permissions.<type>.<perm>(target)` or `provider.grant(target, [...])`) you already use for teams:

```ts
import {
  ORGANIZATION_DEFAULTS,
  REQUIRE_2FA_DEFAULTS,
  createOrganization,
  require2FA,
} from "jive-abstract-organization";

// Reuses declared connector, resourceProvider, resourceGroup, and team consts
const critical = [
  git.permissions.repository.administer(prodRepos),
  npm.permissions.package.publish(corePackages),
];

export default createOrganization({
  ...ORGANIZATION_DEFAULTS,
  name: "acme",
  connectors: [github, npmConnector],
  resources: [prodRepos, corePackages],
  teams: [engineering],
  twoFactor: require2FA({
    ...REQUIRE_2FA_DEFAULTS,
    human: [...critical],
    agent: [...critical, git.permissions.repository["write-source"](prodRepos)],
  }),
});
```

Organizations that keep the default from `ORGANIZATION_DEFAULTS` (`twoFactor: require2FA(REQUIRE_2FA_DEFAULTS)`, which
evaluates to `[]`) experience no behavioral change.

### Independent `human` vs. `agent` configuration

Each `require2FA(...)` call accepts `human` and `agent` arrays independently:

- **`human`** gates interactive person calls through `connectors:on` and `connectors:call`.
- **`agent`** gates automated workflow and worker resource calls through `workflows:callResource` and
  `workers:resourceCall`.
- **Clean merging across actors:** when the same resource target and permission appear in both `human` and `agent`
  (such as spreading `critical` into both arrays above), `require2FA` merges them into a single rule with
  `{ human: true, agent: true }`. Actions listed only under one caller produce `{ human: true, agent: false }` or
  `{ human: false, agent: true }` and only gate that caller category—so in the example above, agents need human 2FA
  approval to write source to `prodRepos`, while humans can still push without a 2FA challenge.

### Narrowing operations, descriptions, and composing rules

`RequireTwoFactorInput` also supports two optional fields (both defaulting to `Option.none()` in
`REQUIRE_2FA_DEFAULTS`):

- **`maybeFunctions`**: restrict a rule to specific connector function or operation names (for example
  `Option.some(["remove"])`). When `Option.none()`, every operation requiring the listed permissions is guarded.
- **`maybeDescription`**: attach a human-readable message shown on the 2FA approval prompt.

When different sets of actions need different `maybeFunctions` filters or `maybeDescription` messages, pass an array of
`require2FA(...)` calls to `twoFactor`:

```ts
twoFactor: [
  require2FA({
    ...REQUIRE_2FA_DEFAULTS,
    human: [git.permissions.repository.administer(prodRepos)],
    agent: [git.permissions.repository.administer(prodRepos)],
    maybeDescription: Option.some("Confirm administrative changes on production repositories"),
  }),
  require2FA({
    ...REQUIRE_2FA_DEFAULTS,
    agent: [git.permissions.repository["write-source"](prodRepos)],
    maybeFunctions: Option.some(["commitSource", "remove"]),
    maybeDescription: Option.some("Approve agent source commits or deletions on production repositories"),
  }),
],
```

### Runtime enforcement and approval lifecycle

Declarative 2FA rules always **fail closed** at runtime:

1. **Challenge issued on unapproved call.** When a matching `human` or `agent` action runs without a fresh approval,
   the organization server refuses to execute the connector call, stores a pending challenge in `twoFactorChallenges`
   (default 10-minute TTL, `DEFAULT_TWO_FACTOR_CHALLENGE_TTL_MS`), and returns
   `{ status: "two_factor_required", challengeId, ... }`. Each challenge is fingerprinted to the caller, target
   resource, permission, function name, exact argument digest (`argsHash`), and (for agents) workflow, `step`, and run.
2. **Review and verify via `twoFactor` functions.** Pending challenges are inspected and decided through the generated
   `twoFactor` Convex module (`dist/convex/twoFactor.ts`):
   - `twoFactor:listPending` lists unexpired pending challenges visible to the caller via the `by_org_status_expires`
     index (`["organization", "status", "expiresAt"]`), avoiding unbounded table scans and expired rows (alongside
     `twoFactor:getChallenge` and `twoFactor:listRules`).
   - `twoFactor:approve` is a Convex **`action`** (backed by atomic internal `_prepareApprove`, `_expireChallenge`, and
     `_commitApprove` helpers exported in generated `dist/convex/twoFactor.ts`) that approves a pending challenge after
     cryptographically verifying a fresh WebAuthn/passkey assertion (or a configured `maybeVerifyProof` override).
   - `twoFactor:deny` rejects a pending challenge so the action cannot proceed under it.
3. **Single-use consumption, expiry, and denial cooldown.** Retrying the guarded action once approved atomically marks
   the challenge `consumed` and proceeds. Challenges transition from `pending` to `approved` → `consumed`, or
   terminally to `denied` or `expired` (pending and approved rows whose `expiresAt <= now` transition to `"expired"` on
   `approve`, `deny`, or retry). Consumed, expired, denied, or mismatched approvals cannot be replayed. After a
   challenge is denied, retrying the exact same fingerprinted action fails closed without reopening a new pending
   challenge during the 15-minute denial cooldown (`DEFAULT_TWO_FACTOR_DENIAL_COOLDOWN_MS`, configurable via
   `twoFactorAuth`), protecting approvers from retry spam.

Who may approve or deny a challenge depends on the caller category:

| Challenge actor | Who may approve or deny |
| --- | --- |
| `human` | The requesting person (`account:<id>`) or an organization `admin` (`*`) |
| `agent` | An organization `admin` (`*`), or a member with `workflows:manage` or `connectors:manage` |

### Cryptographic WebAuthn verification and passkey sync

**Built** in `jive-abstract-organization` `0.99.0` (with Convex `action`-based `twoFactor:approve` and Android passkey
origins in `0.101.0`, synced originating `deviceName` in `0.107.0`, and resolved `connectionId` binding in `0.113.0`). By default, `twoFactor:approve` performs
WebAuthn Level 3 §7.2 cryptographic assertion verification in Web Crypto for `method: "passkey"` and `"webauthn"`
(accepted via `verification.assertion` or a JSON-encoded `verification.proof`):

- **Action + atomic internal helpers (`0.101.0+`):** `twoFactor:approve` runs as a Convex **`action`** backed by three
  internal functions exported in generated `dist/convex/twoFactor.ts`: `_prepareApprove` (internal query validating
  caller authority, challenge state, bound challenge, and synced passkey lookup), `_expireChallenge` (internal mutation
  marking expired pending challenges), and `_commitApprove` (internal mutation that atomically re-verifies existence,
  caller authority, pending status, expiry, `challengeNonce`/`argsHash`/`webAuthnChallenge` immutability, and passkey
  registration before committing approval).
- **Local passkey verification via `sessionSync`:** `@jive-sh/server` `0.83.0+` syncs each member's public passkey
  credentials (`credentialId` and COSE/SPKI `publicKey`) over the signed `POST /jive/session-sync` endpoint
  (`upsert`/`snapshot` session `passkeys` and `syncPasskeys` events) into the organization's `syncedPasskeys` table
  (indexed by `by_organization_account` and `by_organization_credential`). `twoFactor:approve` looks up the approving
  account's key locally from `syncedPasskeys` (or through an optional `maybeLookupPasskeys` override) with zero
  passkey-lookup network round-trips.
- **Originating device name sync via `sessionSync` (`0.107.0+`):** `@jive-sh/server` `0.89.0+` syncs an optional
  `deviceName` (preferring the device's nickname over its OS name) on `sessionSync` `upsert` and `snapshot` payloads
  into the organization's `syncedSessions` table. Starting in `jive-abstract-organization` `0.107.0`, challenges
  expose `deviceName` on `TwoFactorChallengeSummary` (`twoFactor:listPending`, `twoFactor:getChallenge`,
  `twoFactor:approve`, `twoFactor:deny`) and `two_factor_required` responses so approval prompts can show which
  device initiated a request.
- **Cryptographic assertion checks:** verifies constant-time credential ID match (and `rawId` when present),
  `clientDataJSON` (`type === "webauthn.get"`, constant-time `challenge` match against the bound `webAuthnChallenge`,
  allowed `origin`, and `crossOrigin !== true`), `authenticatorData` (≥ 37 bytes, `SHA-256(rpId)` prefix, User Present
  `UP`, and User Verified `UV` when `requireUserVerification` is `true`), and the signature over
  `authenticatorData || SHA-256(clientDataJSON)` for **ES256**, **RS256**, and **Ed25519** keys encoded as
  **COSE_Key** or **SPKI**.
- **Android passkey origins (`android:apk-key-hash:<hash>`, `0.101.0+`):** when an assertion's `clientDataJSON` claims
  an Android origin (`android:apk-key-hash:<hash>`), `twoFactor:approve` fetches `${origin}/.well-known/assetlinks.json`
  for each configured `http(s)://` origin in `expectedOrigins` (or the `ASSET_LINKS_URL` environment variable override
  when set; injectable via `maybeFetchAssetLinks`), and accepts **only** `android_app` statements granted
  `delegate_permission/common.get_login_creds` (failing closed if Digital Asset Links cannot be fetched or parsed).
  Android assertions undergo the exact same `rpId` hash, bound `webAuthnChallenge`, `UP`/`UV`, signature, and
  approving-account passkey ownership checks. Browser ceremonies perform **zero outbound fetches**.
- **Relying-party defaults and overrides:** deployment defaults resolve `TWO_FACTOR_WEBAUTHN_RP_ID`,
  `TWO_FACTOR_WEBAUTHN_ORIGINS` (comma-separated), or `WEBSITE_DOMAIN`, falling back to `rpId: "jive.sh"`,
  `expectedOrigins: ["https://jive.sh"]`, and `requireUserVerification: true` (overridable programmatically via
  `maybeWebAuthn`).
- **Custom and TOTP verifiers (`maybeVerifyProof`):** when `maybeVerifyProof` is unset (`Option.none()`), `"totp"`
  fails closed. Organizations requiring TOTP or a custom verifier can pass `maybeVerifyProof` to
  `twoFactorFunctions(...)`, receiving
  `{ organization, account, challengeId, challengeNonce, webAuthnChallenge, argsHash, verification }`.

### Exact-change binding and approval screen payload

Every 2FA approval is cryptographically bound to the exact action payload and the approving account:

- **`argsHash`, `connectionId`, and `step` binding:** `argsHash` is the lowercase hex SHA-256 digest of the canonical JSON (recursively
  sorted keys) of the action's arguments excluding auth/approval transport fields (`sessionToken`,
  `twoFactorApprovalId`). `argsHash`, canonical resolved `connectionId` (`<mount>:<componentConnection>`, `0.113.0+`),
  and `step` are all part of the challenge `fingerprint`, preventing replay across different connections, argument
  payloads, workflow steps, or runs.
- **Bound `webAuthnChallenge`:** derived as `base64url(SHA-256("jive-2fa-v1:" + canonicalJson(...)))`, domain-separated
  with `jive-2fa-v1:` and binding `organization`, `challengeId`, `challengeNonce` (32-byte random base64url nonce),
  `actor`, `requestedBy`, `approverAccountId`, `provider`, `resourceType`, `connectorMount`, `connectionId` (`0.113.0+`),
  `instance`, `permission`, `functionName`, `step`, `argsHash`, and `expiresAt`.

To keep approval prompts accurate without trusting caller-supplied descriptions or exposing secrets,
`TwoFactorChallengeSummary` responses (`twoFactor:listPending`, `twoFactor:getChallenge`, `twoFactor:approve`, and
`twoFactor:deny`) and `two_factor_required` responses include server-generated approval screen fields:

| Field | Description |
| --- | --- |
| `changeSummary` | Server-generated plain-English, secret-free summary of the action (≤ 200 chars): renders contextual human sentences for common resource actions (such as merging or opening pull requests, creating or deleting branches, creating or publishing releases, updating resource settings, creating or deleting resources, and running/deploying/launching/triggering targets) and falls back cleanly to sanitized action arguments; sensitive keys such as `secret`, `token`, `password`, `passwd`, `key`, `auth`, `cookie`, `credential`, `private`, `bearer`, `signature`, and `proof` are omitted and counted as redacted |
| `actionLabel` | Plain human-readable action label (for example `"Commit source"` for `commitSource`) |
| `resourceTypeLabel` | Plain human-readable resource type label (prefers the connector schema `label`, for example `"Repository"`) |
| `targetLabel` | Clear human-readable target label (declared resource name or concrete instance ID, or `"All <plural>"` / `"Organization-wide (<connectorMount>)"`—never raw `"*"`) |
| `connectionId` | Optional canonical resolved connection identifier (`<mount>:<componentConnection>`) bound to the challenge and approval (`jive-abstract-organization` `0.113.0+`) |
| `deviceId` | Optional originating device ID from `syncedSessions` for human requests |
| `deviceName` | Optional human-readable originating device name from `syncedSessions` (`@jive-sh/server` `0.89.0+` `sessionSync` `upsert`/`snapshot`, preferring nickname over OS name), exposed on `TwoFactorChallengeSummary` (`twoFactor:listPending`, `twoFactor:getChallenge`, `twoFactor:approve`, `twoFactor:deny`) and `two_factor_required` responses (`jive-abstract-organization` `0.107.0+`) |
| `serverNow` | Server epoch timestamp (`number`, in milliseconds) returned on `TwoFactorChallengeSummary` alongside `expiresAt` so mobile and web clients can compute accurate expiry countdowns regardless of local device clock skew |
| `challengeNonce` | 32-byte cryptographically random base64url nonce bound to the challenge |
| `webAuthnChallenge` | Bound `jive-2fa-v1:` WebAuthn challenge digest for the calling approver (included on `listPending` and `getChallenge`, and on `two_factor_required` for self-approving human callers) |
| `argsHash` | Canonical SHA-256 hex digest of the action's arguments (excluding `sessionToken` and `twoFactorApprovalId`) |

> **CI actions (planned follow-up):** Declarative 2FA configuration for CI pipeline actions is not yet wired and is a
> planned follow-up, expected to integrate with GitHub Actions human approvals and environments.

## Observability and telemetry

An organization connects an observability connector such as `jive-connector-maple` once in `src/index.ts`, grants team
access to metrics and dashboards through `observability`, and can pair organization Convex extensions with that
connector to track Convex deployment usage and reconcile dashboards from code.

### Wiring observability resources and grants

**Built** ([`jive-sh/organization`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/index.ts)
`0.59.0`). Declare the `maple` connector (`mapleIdentity`), wrap `observability` from
`jive-resource-provider-observability`, and attach `metric`, `monitor`, `log`, or `dashboard` permissions to teams:

```ts
import { mapleIdentity } from "jive-connector-maple";
import { observability } from "jive-resource-provider-observability";

export const maple = connector({
  ...CONNECTOR_SPEC_DEFAULTS,
  mount: "maple",
  identity: mapleIdentity,
});

export const observabilityProvider = resourceProvider(observability);

export const observabilityMetrics = observabilityProvider.resource("metric", { connector: maple, id: "*" });
export const observabilityDashboards = observabilityProvider.resource("dashboard", { connector: maple, id: "*" });

// Inside defineTeam({ ... }):
// observabilityProvider.permissions.metric.read(observabilityMetrics)
// observabilityProvider.grant(observabilityDashboards, ["read", "write"])
```

Once connected ([Connecting Maple](/resources/connect/#connecting-maple)), team members query metrics and manage
dashboards through `jive org <org> on observability.*`, while [CI/CD step telemetry](/packages/cicd/#step-telemetry)
(`cicd/ci.step.*`) and [workflow step telemetry](/workflows/#workflow-step-telemetry) (`workflows/workflow.step.*`)
ingest automatically into the organization's bound `observability.metric` connector under ephemeral single-call grants.

### Convex usage telemetry (`jive.convex.*`)

**Built** in `jive-sh/organization` `0.59.0` via organization Convex extensions (`maybeExtensions`:
[`convexTelemetry.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/convexTelemetry.ts),
[`convexTelemetryModel.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/convexTelemetryModel.ts),
and [`crons.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/crons.ts)).

Every 5 minutes, a fail-open cron (`convexTelemetry:collectAndEmit`) reads current-month usage across every cloud
deployment in the organization's connected Convex team (`backendHostConvex` `usage:teamUsage`) and emits a batch into
the organization's namespace (`<org>`) through `maple` `metrics:ingestBatch` under a single-call ephemeral grant. Stored
deployment snapshots (`convexUsageSnapshots`) advance only after Maple accepts the batch, so transient outages preserve
exact deltas, and UTC calendar-month rollovers compute the new month's delta without a false spike.

For each Convex usage metric, the emitter produces three series (tagged with `deployment`, `project`, `organization`,
`environment`, and `seed_status`):

| Series suffix | Kind | Measures |
| --- | --- | --- |
| `<stem>.monthly_total` | Gauge | Cumulative UTC calendar-month total |
| `<stem>.interval_delta` | Counter | Non-negative increment since the previous accepted snapshot |
| `<stem>.rate_per_hour` | Gauge | Instantaneous hourly burn rate (`delta / elapsedHours`) for spike alerting |

Known Convex usage metrics map to deterministic `jive.convex.*` stems: `jive.convex.database_io_gb`,
`jive.convex.function_calls`, `jive.convex.data_egress_gb`, `jive.convex.query_mutation_compute_gb_hours`,
`jive.convex.action_compute_convex_gb_hours`, `jive.convex.action_compute_cpu_gb_hours`,
`jive.convex.action_compute_node_js_gb_hours`, `jive.convex.search_query_gb`, and
`jive.convex.ai_gateway_cost_dollars`. Each run also emits `jive.convex.scrape.deployments_total` (gauge, attributes
`organization` and `status: "ok" | "error"`) so unavailable deployments surface visibly.

### Declarative Maple dashboards

**Built** in `jive-sh/organization` `0.59.0`
([`observabilityDashboardSpec.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/observabilityDashboardSpec.ts),
[`convexTelemetry.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/convexTelemetry.ts),
and [`crons.ts`](https://github.com/jive-sh/organization/blob/ee94bc1946e65a8a45999e0e7418796739f919d7/src/extensions/crons.ts)).

Dashboards are defined as typed `DashboardSpec` objects (`jive-resource-provider-observability`) in version-controlled
TypeScript and reconciled hourly by `convexTelemetry:syncDashboards` (or on demand for one dashboard key via
`convexTelemetry:syncDashboard`):

- **Hash-gated idempotency:** Each spec's SHA-256 digest (`specHash`) is recorded in `observabilityDashboards`; unchanged
  specs skip Maple API calls completely.
- **Safe updates and fail-open behavior:** Updates pass `expectedVersion` for optimistic concurrency, fall back to
  tag-based discovery if a dashboard was recreated or modified out of band, use single-call ephemeral grants, and fail
  open if Maple is disconnected or `observability.dashboard` is not enabled on the connection.

`jive-sh/organization` reconciles two managed dashboards:

| Dashboard key | Namespace | Covers |
| --- | --- | --- |
| `cicd-pipeline-metrics` | `cicd` | CI/CD wall-clock time, average step durations, run counts, and failure rates across steps, repositories, and abstractions (`cicd/ci.step.*`) |
| `jive-observability` | `<org>` | Unified three-stream overview combining Convex deployment spend, I/O, and compute (`jive.convex.*`), CI pipeline timings (`cicd/ci.step.*`), and workflow step wait, input, and execution durations (`workflows/workflow.step.*`) |

## CI/CD validation and deployment

An organization repository uses the standard six [CI/CD hooks](/packages/cicd/) supplied by
`jive-abstract-organization`. Three hooks govern `src/index.ts` and the generated Convex app:

### `jive-organization cicd build`

Compiles `src/index.ts` into the deployable Convex app under `dist/` (`dist/convex.json` and `dist/convex/*.ts`):

- Extracts your declared connectors, workflows, resources, teams, `twoFactor` rules, and optional runtime capabilities
  (`maybeWorkers`, `maybeCompute`, `maybeRepositoryAccounts`, `maybeDependencies`, `comments`, `proposals`,
  `maybeExtensions`).
- Emits the Convex app config, schema (including `twoFactorTables` and `sessionSyncTables` with `syncedPasskeys`), HTTP
  router, and platform function modules under `dist/convex/`—including `dist/convex/twoFactor.ts` (exporting
  `listRules`, `listPending`, `getChallenge`, the `approve` action, `deny`, and internal `_prepareApprove`,
  `_expireChallenge`, `_commitApprove`, and `_recordOrConsume` helpers) and
  `twoFactorAuth(organizationDefinition.twoFactorPolicy)` wired into `connectors` and `workflows`—while keeping
  `dist/convex/convex.config.ts` fast by omitting workflow step imports.
- Copies any custom extension modules configured via `maybeExtensions` into `dist/convex/`.

### `jive-organization cicd audit`

Runs during the build/audit phase (on pull requests and pushes to `main`) to build and validate the organization before
anything can be merged or deployed:

- Runs the build step to emit `dist/convex/` and type-checks both the package (`tsconfig.json`) and the generated Convex
  app (`dist/convex/tsconfig.json`).
- Runs Convex scan linting against the generated Convex app so unbounded table scans fail in CI.
- Validates connector, resource provider, resource, and resource group references so dangling or mismatched bindings
  fail in CI rather than at runtime.
- Checks team definitions (including protecting the default `admin` team invariants), verifies that every attached
  provider permission and `orgPermissions` entry is valid, and validates that every `twoFactor` rule references an
  installed connector mount and enables at least one of `human` or `agent`.

### `jive-organization cicd deploy`

Runs on deploy after compiling `src/index.ts` into `dist/convex/`:

- Provisions/verifies the organization's Convex deployment target.
- Pushes the generated `dist/convex/` functions and schema (including `organizationTeamMemberships`).
- Completes any pending initial Git-host or Convex self-connection handoff from `organizations:create`.
- Runs post-deploy readback verifying every declared connector mount and installed workflow (`0.105.0+`), and for
  organizations with `maybeCompute` `launcher: true`, executes an atomic single-query `computeLauncher:readback`
  check confirming the active `computePreparation` row, `computeSchedules` pointer, and scheduled `computeLauncher:wake`
  job are intact (`0.110.0+`).
- Calls **`teams:syncResourceGrants`** on the organization's Convex server, reconciling the teams, provider resource
  grants, and organization capabilities declared in `src/index.ts` with the live authorization state enforced
  for every user, pipeline, and agentic workflow.

Because `teams:syncResourceGrants` is declarative and idempotent, removing a permission or resource from a team in
`src/index.ts` revokes the corresponding grant on the next deploy—keeping runtime access strictly aligned
with your version-controlled source of truth.
