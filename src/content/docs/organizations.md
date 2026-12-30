---
title: Organizations & Teams
description: Declarative organization IaC in TypeScript, the default admin team, IaC teams vs. database users, and CI/CD grant synchronization.
---

Every Jive organization runs its own Convex server built with `jive-abstract-organization`, while hiding Convex
completely behind a single Alchemy-style TypeScript entrypoint (`src/index.ts`). Rather than maintaining hand-written
`src/convex/` boilerplate or `convex.json`—or clicking through dashboards to wire up repositories, package registries,
and team roles—you declare your organization's connectors, workflows, resources, resource groups, and teams in
`src/index.ts` importing directly from `"jive-abstract-organization"`.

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
| `createOrganization` | Top-level builder that assembles connectors, workflows, resource providers, resource groups, teams, and optional runtime capabilities (`maybeWorkers`, `maybeCompute`, `maybeRepositoryAccounts`, `maybeDependencies`, `comments`, `proposals`, `maybeExtensions`) into an `organizationDefinition` |
| `connector` | Declares a connected outside system (e.g. Convex, GitHub, npm, DigitalOcean, Cloudflare) with optional static `componentEnv` overrides; credentials stay sealed in the org's Convex keychain |
| `resourceProvider` | Binds a typed resource provider (such as git hosting or package registry) to a declared `connector` const, exposing resource constructors and typed permission builders |
| `resourceGroup` | Groups related resource consts into a named logical unit so permissions can be granted once across a set of resources |
| `defineTeam` | Declares a named team and attaches provider resource permissions and `orgPermissions` to it |
| `orgPermissions` | Typed organization-level capabilities (such as managing team memberships, approving deployments, or managing connectors and workflows) |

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

## CI/CD validation and deployment

An organization repository uses the standard six [CI/CD hooks](/packages/cicd/) supplied by
`jive-abstract-organization`. Three hooks govern `src/index.ts` and the generated Convex app:

### `jive-organization cicd build`

Compiles `src/index.ts` into the deployable Convex app under `dist/` (`dist/convex.json` and `dist/convex/*.ts`):

- Extracts your declared connectors, workflows, resources, teams, and optional runtime capabilities (`maybeWorkers`,
  `maybeCompute`, `maybeRepositoryAccounts`, `maybeDependencies`, `comments`, `proposals`, `maybeExtensions`).
- Emits the Convex app config, schema, HTTP router, and platform function modules under `dist/convex/`, keeping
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
- Checks team definitions (including protecting the default `admin` team invariants) and verifies that every attached
  provider permission and `orgPermissions` entry is valid.

### `jive-organization cicd deploy`

Runs on deploy after compiling `src/index.ts` into `dist/convex/`:

- Provisions/verifies the organization's Convex deployment target.
- Pushes the generated `dist/convex/` functions and schema (including `organizationTeamMemberships`).
- Completes any pending initial Git-host or Convex self-connection handoff from `organizations:create`.
- Calls **`teams:syncResourceGrants`** on the organization's Convex server, reconciling the teams, provider resource
  grants, and organization capabilities declared in `src/index.ts` with the live authorization state enforced
  for every user, pipeline, and agentic workflow.

Because `teams:syncResourceGrants` is declarative and idempotent, removing a permission or resource from a team in
`src/index.ts` revokes the corresponding grant on the next deploy—keeping runtime access strictly aligned
with your version-controlled source of truth.
