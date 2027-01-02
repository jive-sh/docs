---
title: Organizations & Teams
description: Declarative organization IaC in TypeScript, the default admin team, IaC teams vs. database users, authorization in organization code, declarative 2FA requirements on resource actions, and CI/CD validation and deployment.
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
`dist/` and pushes `dist/convex/`. The declared teams, repository grants and workflow grants ship inside that code:
the organization's server decides every connector call against them itself, and connectors hold no copy
([Authorization in organization code](#authorization-in-organization-code)).

## Declarative organization IaC

Organization IaC follows an **Alchemy-style** composable TypeScript model: you declare `connector` consts (every newly
scaffolded organization predeclares `backendHostConvex` and its `git-host` connector such as `github` so the initial
handoff connects automatically), pass connectors into `resourceProvider` to construct typed resource consts and
`resourceGroup`s, and wire both provider permissions and organization capabilities (`orgPermissions`) onto teams with
`defineTeam` inside `createOrganization`.

### Core primitives

| Primitive | Role |
| --- | --- |
| `createOrganization` | Top-level builder that assembles connectors, workflows, resource providers, resource groups, teams, `repositoryGrants`, `workflowGrants`, declarative `twoFactor` rules, and optional runtime capabilities (`maybeWorkers`, `maybeCompute`, `maybeRepositoryAccounts`, `maybeDependencies`, `comments`, `proposals`, `maybeExtensions`) into an `organizationDefinition` |
| `connector` | Declares a connected outside system (e.g. Convex, GitHub, npm, DigitalOcean, Cloudflare) with optional static `componentEnv` overrides; credentials stay sealed in the org's Convex keychain |
| `resourceProvider` | Binds a typed resource provider (such as git hosting or package registry) to a declared `connector` const, exposing resource constructors and typed permission builders |
| `resourceGroup` | Groups related resource consts into a named logical unit so permissions can be granted once across a set of resources |
| `defineTeam` | Declares a named team and attaches provider resource permissions and `orgPermissions` to it |
| `orgPermissions` | Typed organization-level capabilities (such as managing team memberships, approving deployments, or managing connectors and workflows) |
| `defineRepositoryGrants` | Declares the resource permissions one repository's GitHub Actions jobs hold, by the repository's numeric GitHub ID: its deploy jobs (`scope: "deploy"`, optionally one environment) or its narrower CI jobs (`scope: "ci"`) |
| `defineWorkflowGrants` | Declares the resource permissions one installed workflow holds, by the workflow's name |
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
| **Connectors, providers, resources, resource groups, teams, and repository and workflow grants** | **IaC** in `src/index.ts` | Edited in TypeScript, compiled into `dist/convex/`, reviewed in a PR, validated by `jive-organization cicd audit`, and enforced by the deployed code |
| **User accounts and organization memberships** | Jive's central server stores [accounts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/schema.ts#L168-L171) and [organization memberships](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/schema.ts#L471-L478) | An [organization owner](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/README.md#L600-L605) adds or removes members and assigns the `owner` or `member` role. |
| **Team assignments** | Each organization's Convex database stores [`organizationTeamMemberships`](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/app/teams/tables.ts#L5-L24) | A member with [`teams:manage`](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/app/teams/functions.ts#L259-L312) can change assignments without a pull request or redeploy. |

An organization member can belong to zero or more teams. They receive the combined permissions of all their teams.
The organization must keep at least one member on the `admin` team.

For example, if both `engineering` and `operators` grant access to a repository, a member of both teams keeps
access when they leave `engineering`. Removing their last team assignment removes all team-granted access.
They still belong to the organization and keep their Jive account.

Members authenticate with a [Jive session](/server/sessions/). Under
[authorization in organization code](#authorization-in-organization-code), the organization checks their current team
assignments when authorizing each connector call, so changes to team assignments require no credential rotation.

## Authorization in organization code

**Built** in `jive-abstract-organization` `0.112.0`
([jive-sh/jive-abstract-organization#77](https://github.com/jive-sh/jive-abstract-organization/pull/77), for
[#64](https://github.com/jive-sh/jive-abstract-organization/issues/64)), with the matching connector contract in
`jive-abstract-connector` `0.35.0` and `@jive-sh/workflow-platform` `7.0.0`. `0.112.0` and the later versions on this
page are on the repository's `main` branch; npm's `latest` is still `0.107.1`.

The organization's server makes every authorization decision, and a connector makes none:

1. **The organization authenticates the caller**: a person's synced session, a GitHub Actions job's CI session, or a
   workflow run's session.
2. **It decides in its own code** whether that caller may run the action on the resource
   ([`authorizeConnectorAction`](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/connectors/authorization.ts#L705-L811)):
   - a person holds the union of the grants of their teams, read from `organizationTeamMemberships`;
   - a deploy job holds its repository's `defineRepositoryGrants` rules with `scope: "deploy"` (and, when a rule names
     one, only in that GitHub environment);
   - a narrower CI job holds only its repository's `scope: "ci"` rules, never the deploy rules;
   - a workflow's run may act on the resource bound to each resource the workflow declares, within the permissions it
     declares for it, and beyond that holds only the `defineWorkflowGrants` rules for that workflow;
   - a CI job may always send its own `cicd` metrics to the organization's bound or default `observability.metric`
     connection, and nothing else through that rule.

   The Convex database is read only for the human state that changes at runtime (team memberships, bindings,
   defaults). Every other rule is compiled from `src/index.ts`.
3. **It calls the connector with `connection`, `organization` and the resource's immutable ID.** A resource name is
   resolved to its immutable ID from the declared resources or the connector's `resolve` action, and the call fails
   closed when they disagree or the ID can't be read.
4. **The connector unseals that connection's credential and calls the outside system**, which enforces what the
   account itself may reach. Since `jive-abstract-connector` `0.35.0`, a connector has no `allow`, `authorized` or
   `caller`. Its deprecated `grants` table stays only so live deployments can drain it in bounded batches with
   `connection.clearGrants({ limit? })` until it answers `{ done: true }`. A later release removes the table
   ([README](https://github.com/jive-sh/jive-abstract-connector/blob/0fbdbe620ce3c72050bc1a633242a5f92f51d57f/README.md#L499-L505)).

`0.112.0`, which adopts `@jive-sh/workflow-platform` `7.0.0`, removed the functions that used to copy grants into
connectors: `teams:syncResourceGrants`, `connectors:allow`, `connectors:caller`, `compute:allow` and
`workflows:provisionResource`.
Deploy no longer runs `teams:syncResourceGrants`, even on a server that still exports it
([deploy-hooks.test.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/test/deploy-hooks.test.ts#L546-L570)).
Removing a permission from a team, a repository grant or a workflow grant in `src/index.ts` takes effect as soon as
that deploy's code is live.

**Legacy grant synchronization, until cutover.** An organization still on a released `jive-abstract-organization`
(0.107.1 or earlier) works the older way: its code, not the connector, holds the policy, but it copies each team,
repository and workflow grant into every connected account's `grants` table with `connection.allow`, and the connector
checks each call against that copy. `jive-sh`'s own organization runs this way today
([`syncResourceGrants`](https://github.com/jive-sh/organization/blob/50e4657c4066cd694b55ee2df76c05cc4a02687e/src/extensions/teams.ts#L84-L119))
until its [cutover](https://github.com/jive-sh/organization/issues/33) to the contract above.

### Repository and workflow grants

A GitHub Actions job and a workflow get their permissions the way a team does, from the same typed permission
builders:

```ts
import { Option } from "effect";
import {
  ORGANIZATION_DEFAULTS,
  REPOSITORY_GRANTS_DEFAULTS,
  createOrganization,
  defineRepositoryGrants,
  defineWorkflowGrants,
} from "jive-abstract-organization";

// Reuses declared connector, resourceProvider, resource, resourceGroup, and team consts
const webAppDeploys = defineRepositoryGrants({
  ...REPOSITORY_GRANTS_DEFAULTS, // scope: "deploy", no environment
  repositoryId: "123456789", // the repository's numeric GitHub ID
  maybeRepository: Option.some("acme/web-app"),
  permissions: [npm.permissions.package.publish(corePackages)],
});

const commentAnswering = defineWorkflowGrants({
  workflow: "commentAnswering",
  permissions: [git.permissions.repository.read(coreRepos)],
});

export default createOrganization({
  ...ORGANIZATION_DEFAULTS,
  name: "acme",
  connectors: [github, npmConnector],
  resources: [coreRepos, corePackages],
  teams: [engineering],
  repositoryGrants: [webAppDeploys],
  workflowGrants: [commentAnswering],
});
```

`defineRepositoryGrants` throws on a `repositoryId` that isn't a numeric GitHub ID, and on a `scope: "ci"` rule that
names an environment ([organization-declaration.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/src/shared/organization-declaration.ts#L922-L953)).

### CI sessions: `POST /ci/session`

**Merged in `jive-abstract-organization` [0.112.0](https://github.com/jive-sh/jive-abstract-organization/commit/686bae52dd3be753bf2567146b5791d87296addd),
not released** (npm's newest is 0.107.1). Before using
[CLI 0.50.0](https://github.com/jive-sh/jive/actions/runs/53237638712/job/164867244526) in a GitHub Actions job, confirm
that your organization serves `/ci/session`. The [rollout](https://github.com/jive-sh/jive/issues/49) remains
unverified. Once the [endpoint](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/app/ci-gate/http.ts#L129-L138)
is available, the job exchanges its GitHub ID token for a short-lived organization session.

- `POST /ci/session` takes the job's GitHub Actions ID token for the audience `jive-organization:<organization>`,
  verifies it, admits a deploy job (`kind: "job"`) or a narrower shared-pipeline CI job (`kind: "ci-job"`) of one of the
  organization's repositories, and answers `{ status: "authenticated", sessionToken, expiresAt, kind, holder }`.
- The session is **stateless**: the token (`jive_org_ci.` prefix) is an HMAC-SHA256-signed payload, domain-separated
  with `jive-ci-session-v1:`, naming the organization, the repository and its owner by their GitHub IDs, the workflow and
  job refs, the ref and the event. No row is written, and every call re-checks the signature, expiry, organization and
  the organization's GitHub owner ID
  ([ci-session.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/ci-session.ts#L14-L18)).
- It expires at the earliest of one hour from now, the ID token's own expiry, and one hour after the ID token was issued
  ([ci-session.ts](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/session-sync/ci-session.ts#L119-L127)).
- The public connector functions (`connectors:discover`, `connectors:on`, `connectors:call`, `connectors:issue`) take
  only a session. The older `/ci/connectors/{discover,on,call,issue}` routes, which take the ID token on every call,
  are deprecated and stay only until every client has moved.
- Run [`jive login --ci`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/README.md#L414-L429) before listing connectors or calling an action.
  Later steps in the same job can reuse `$RUNNER_TEMP/.jive-ci/session.json`. Exclude it from caches and artifacts.
  If the session expires, run `jive login --ci` again. See [CI sessions](/cli/#ci-sessions) for the job settings.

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
- **Local passkey verification via `sessionSync`** (`@jive-sh/server` 0.83.0+). The organization stores the public
  credentials (`credentialId` and COSE/SPKI `publicKey`) it receives through the signed `POST /jive/session-sync`
  endpoint in `syncedPasskeys` (indexed by `by_organization_account` and `by_organization_credential`). Credentials
  arrive in `upsert`, `snapshot` and `syncPasskeys` events. `twoFactor:approve` checks the approving account's key
  locally unless `maybeLookupPasskeys` overrides the lookup. A newly added key may be absent if the organization
  falls outside the [session sync delivery limit](/server/sessions/#session-sync).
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

An organization connects an observability connector such as `jive-connector-maple` once in `src/index.ts` and grants
team access to metrics and dashboards through `observability`.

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
dashboards through `jive org <org> on observability.*`. [Workflow step telemetry](/workflows/#workflow-step-telemetry)
(`workflows/workflow.step.*`) ingests into the organization's bound `observability.metric` connector.
[CI/CD step telemetry](/packages/cicd/#step-telemetry) (`cicd/ci.step.*`) is paused, so no CI samples arrive today.
In `jive-abstract-organization` `0.112.0` and later (merged, not released), the organization authorizes both in its
own code, and the connector holds no grant for them
([Authorization in organization code](#authorization-in-organization-code)).

### Convex usage telemetry and Maple dashboards

**Removed** in `jive-sh/organization` `0.62.5`
([c8814ce](https://github.com/jive-sh/organization/commit/c8814ced48adb9e89d87ea5dd3a9f7837f8590ab)). The organization's
own Convex extensions that scraped Convex usage into `jive.convex.*` metrics and reconciled Maple dashboards on a cron
are deleted. **Planned, not built:** native Convex Log Streams into Maple, with dashboards and monitors declared and
applied at deploy time ([jive-sh/jive-abstract-organization#67](https://github.com/jive-sh/jive-abstract-organization/issues/67)).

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

Deploy writes no grants anywhere. Since `0.112.0` the teams, repository grants, workflow grants and organization
capabilities declared in `src/index.ts` are part of the pushed code, and the organization's server checks every call
against them ([Authorization in organization code](#authorization-in-organization-code)). So removing a permission or
resource from a team in `src/index.ts` revokes it the moment that deploy's code is live, keeping runtime access
strictly aligned with your version-controlled source of truth.
