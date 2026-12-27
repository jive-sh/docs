---
title: Organizations & Teams
description: Declarative organization IaC in TypeScript, the default admin team, IaC teams vs. database users, and CI/CD grant synchronization.
---

Every Jive organization runs its own Convex server built with `jive-abstract-organization`. Rather than clicking through
dashboards to wire up repositories, package registries, and team roles—or handing out long-lived API keys to developer
laptops—you declare your organization's connectors, resources, resource groups, and teams in TypeScript
(`organizationDefinition.ts`).

When a pull request opens, `jive-organization cicd audit` validates the definition. When `main` deploys,
`jive-organization cicd deploy` reconciles the declared team grants into the organization's Convex server through
`teams:syncResourceGrants`.

## Declarative organization IaC

Organization IaC follows an **Alchemy-style** composable TypeScript model: you declare a `connector` const, pass that
connector into a `resourceProvider` to construct typed resource consts and `resourceGroup`s, and wire both provider
permissions and organization capabilities (`orgPermissions`) onto teams with `defineTeam` inside `createOrganization`.

### Core primitives

| Primitive | Role |
| --- | --- |
| `createOrganization` | Top-level builder that assembles connectors, resource providers, resource groups, and teams into an `organizationDefinition` |
| `connector` | Declares a connected outside system (e.g. GitHub, npm, DigitalOcean, Cloudflare) whose credentials stay sealed in the org's Convex keychain |
| `resourceProvider` | Binds a typed resource provider (such as git hosting or package registry) to a declared `connector` const, exposing resource constructors and typed permission builders |
| `resourceGroup` | Groups related resource consts into a named logical unit so permissions can be granted once across a set of resources |
| `defineTeam` | Declares a named team and attaches provider resource permissions and `orgPermissions` to it |
| `orgPermissions` | Typed organization-level capabilities (such as managing team memberships, approving deployments, or managing connectors and workflows) |

### Example: `organizationDefinition.ts`

```ts
import {
  connector,
  createOrganization,
  defineTeam,
  orgPermissions,
  resourceGroup,
  resourceProvider,
} from "jive-abstract-organization/app/index.js";
import { githubIdentity } from "jive-connector-github";
import { digitalOceanIdentity } from "jive-connector-digitalocean";
import { gitHost } from "jive-abstract-resource-provider-git-host";
import { compute } from "jive-abstract-resource-provider-compute";

// 1. Declare sealed connectors (credentials live in the org's Convex server, never in source control)
const github = connector({ mount: "github", identity: githubIdentity, requestedResources: true });
const doCompute = connector({ mount: "computeDigitalOcean", identity: digitalOceanIdentity, requestedResources: true });

// 2. Wrap resource providers to get typed resource constructors & permission builders
const git = resourceProvider(gitHost);
const computeProvider = resourceProvider(compute);

// 3. Declare resource consts by passing connector consts into resource providers, and group them
const webAppRepo = git.resource("repository", { connector: github, id: "acme/web-app" });
const apiRepo = git.on(github).resource("repository", "acme/api");
const coreRepos = resourceGroup("core-repos", [webAppRepo, apiRepo]);

const workerPool = computeProvider.resource("worker", { connector: doCompute, id: "default-pool" });

// 4. Wire provider permissions and organization capabilities onto teams
const engineering = defineTeam({
  name: "engineering",
  description: "Read workflows, comment, and read core repositories",
  permissions: [
    orgPermissions.connectors.read,
    orgPermissions.workflows.read,
    orgPermissions.workflows.comment,
    orgPermissions.keys.read,
    git.permissions.repository.read(coreRepos),
  ],
});

const operators = defineTeam({
  name: "operators",
  description: "Operate workflows and run compute workers",
  permissions: [
    orgPermissions.connectors.read,
    orgPermissions.workflows.read,
    orgPermissions.workflows.manage,
    computeProvider.permissions.worker.run(workerPool),
  ],
});

// 5. Assemble the organization definition (`admin` team is automatically included by default)
export const organizationDefinition = createOrganization({
  name: "acme",
  connectors: [github, doCompute],
  resources: [coreRepos, workerPool],
  teams: [engineering, operators],
});
```

Notice how values flow directly as TypeScript constants:

- Passing `github` into `git.resource("repository", { connector: github, id: "acme/web-app" })` validates the resource ID format and guarantees the resource is backed by a connector installed in `createOrganization`.
- Passing `coreRepos` into `git.permissions.repository.read(coreRepos)` binds the provider's typed permission directly to the declared resource group rather than repeating raw string identifiers that can drift or typo.
- Adding a repository to `coreRepos` automatically extends every team permission referencing `coreRepos` on the next
  deploy.

## The default `admin` team

Every Jive organization starts with a built-in **`admin`** team by default.

- You do not need to declare `admin` manually in `organizationDefinition.ts` for it to exist; it is provisioned as the
  organization's baseline administrative team.
- Members of `admin` hold full organization administration capabilities—including managing team memberships in
  `organizationTeamMemberships`, connecting outside accounts, and overseeing connectors and workflows.
- Custom teams you define with `defineTeam` sit alongside `admin`, letting you follow least privilege for day-to-day
  engineering, operations, and release roles without locking yourself out of bootstrapping the organization.

## IaC vs. database records: teams are code, users are data

Jive draws a strict boundary between **what permissions a team has** and **which humans currently belong to that team**:

| Concern | Where it lives | How it changes |
| --- | --- | --- |
| **Connectors, providers, resources, resource groups, and teams** | **IaC** in `organizationDefinition.ts` | Edited in TypeScript, reviewed in a PR, validated by `jive-organization cicd audit`, and reconciled on deploy |
| **Users and team memberships** | **Database records** in the organization's own Convex server (`organizationTeamMemberships`) | Managed dynamically at runtime (for example, by an `admin` or an onboarding workflow); no PR or redeploy needed |

Specifically:

- **Users are database records, not IaC.** Keeping individual people out of `organizationDefinition.ts` means hiring,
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
`jive-abstract-organization`. Two hooks specifically govern `organizationDefinition.ts`:

### `jive-organization cicd audit`

Runs during the build/audit phase (on pull requests and pushes to `main`) to validate `organizationDefinition` before
anything can be merged or deployed:

- Verifies that `organizationDefinition` is well-formed and typechecks cleanly.
- Validates connector, resource provider, resource, and resource group references so dangling or mismatched bindings
  fail in CI rather than at runtime.
- Checks team definitions (including protecting the default `admin` team invariants) and verifies that every attached
  provider permission and `orgPermissions` entry is valid.

### `jive-organization cicd deploy`

Runs on deploy after pushing the organization's Convex app:

- Provisions/verifies the organization's Convex deployment target.
- Pushes the organization's Convex functions and schema (including `organizationTeamMemberships`).
- Calls **`teams:syncResourceGrants`** on the organization's Convex server, reconciling the teams, provider resource
  grants, and organization capabilities declared in `organizationDefinition` with the live authorization state enforced
  for every user, pipeline, and agentic workflow.

Because `teams:syncResourceGrants` is declarative and idempotent, removing a permission or resource from a team in
`organizationDefinition.ts` revokes the corresponding grant on the next deploy—keeping runtime access strictly aligned
with your version-controlled source of truth.
