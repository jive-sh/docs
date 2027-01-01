---
title: Introduction
description: What Jive is, how it compiles agent work into deterministic workflows, how it unifies org IAM, infra, polyrepo delivery, and dependencies, and how it fits alongside Bun and Convex.
---

Jive is **the agent that gets you off agents**—an organization-level backend, infrastructure, and workflow control plane
built to **land thousands of commits and command thousands of concurrent agents per day without a single steering
prompt**, while **optimizing token spend toward zero and quality toward perfection**.

Two layers work together in one coherent system:

- **Org backend & developer platform:** declarative organization IaC in TypeScript, team-based zero-credential IAM with
  sealed connectors, vendor-agnostic resource providers, polyrepo workspaces (`jive` CLI), shared CI/CD pipelines via
  abstractions, automated dependency orchestration, and resource provisioning.
- **Durable workflow & provider platform:** typed, BPMN-backed workflows running on Convex and cloud compute that
  automate work across every domain—from PR reviews and dependency rollouts to customer support and finance—plus a
  per-organization model provider API so you can chat with Jive and let it proactively turn recurring work into
  permanent deterministic workflows.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/jive-platforms-dark.svg" />
  <img alt="Organization, the outer circle, holding three separate circles: software factory, binary decompilation, and a business and its operations" src="/jive-platforms-light.svg" width="480" />
</picture>

## Coming from existing tools

Another way to picture Jive's scope is what you get when **Pulumi, Renovate, Nx, Okta, and Bifrost** are designed as
one cohesive system from day one:

| Inspiration | What Jive brings | Where to read more |
| --- | --- | --- |
| **Pulumi** | Declarative organization & resource IaC in TypeScript: connectors, resource providers, resource groups, and teams validated in CI, with declared resources set up on deploy and team permissions enforced in the organization's own code | [Organizations & Teams](/organizations/), [Provisioning](/resources/provision/) |
| **Renovate** | Dependency orchestration: exact version pinning, tracked lockfile preparation, and coordinated updates across independent packages | [Dependency orchestration](#dependency-orchestration-across-independent-packages) |
| **Nx** | Multi-repo workspaces & unified pipelines: keep every package in its own repository while developing in one linked checkout and shipping via shared abstractions | [CLI](/cli/#workspace-layout), [Abstractions](/packages/abstracts/), [CI/CD hooks](/packages/cicd/) |
| **Okta** | Centralized team-based identity, permissions, and org-held credentials: no secrets on developer laptops or in CI; joining a team immediately grants the permissions you need | [Organizations & Teams](/organizations/), [Sessions](/server/sessions/), [Credentials](/resources/credentials/) |
| **Bifrost** | Per-org model provider & personalized agent interface: an inference API per organization backed by a default workflow that proactively compiles recurring work into permanent workflows | [Every org gets its own provider workflow](#every-org-gets-its-own-provider-workflow), [Workflows](/workflows/) |

## The missing piece in the developer's toolset

Jive is a complementary tool in the same philosophical line as **Bun** and **Convex**—streamlined, batteries-included,
convention-over-configuration tools that replace sprawling glue code with one cohesive layer per concern.

Modern stacks have steadily collapsed fragmented tooling into opinionated, cohesive layers:

- **Bun** consolidated the local developer toolchain—package management, installs, runtime, linting, formatting, and
  testing—into one fast, batteries-included tool.
- **Convex** consolidated the application backend and runtime infrastructure—databases, queues, scheduling, reactive
  state, and file storage—into one coherent platform.
- **Jive** fills the gap between them: the organizational infrastructure, IAM, delivery, and automation layer that teams
  still stitch together from scattered project templates, hand-written CI YAML, deploy scripts, ad-hoc access control,
  and fragile agent loops.

| Concerns | Covered by | What it handles |
| --- | --- | --- |
| Package management & installs | **Bun** | Dependency installation, lockfiles, and package scripts |
| Runtime | **Bun** | Running TypeScript and JavaScript locally and in CI |
| Linting, formatting & testing | **Bun** | Code quality, formatting, and fast test execution |
| Templates | **Jive** | [Abstractions](/packages/abstracts/) that scaffold new packages and own shared config schemas |
| Workflows & provider APIs | **Jive** | Shared [CI/CD pipelines](/packages/cicd/), durable typed [workflows](/workflows/), and per-org model provider endpoints |
| Deploy & dependency orchestration | **Jive** | Declarative [resource provisioning](/resources/provision/), dependency pinning, lockfile prep, and coordinated rollouts across repositories |
| Authz & access control | **Jive** | Team-based permissions in [organization IaC](/organizations/), passkey/OIDC [sessions](/server/sessions/), and sealed org credentials |
| Databases | **Convex** | Reactive database, schemas, and transactional server functions |
| Queues & runtime infra | **Convex** | Queues, scheduled jobs, file storage, durable state, and backend infrastructure (including the server every Jive organization runs on) |

Each tool owns its layer under the same convention-over-configuration philosophy—replacing brittle glue code with a
streamlined stack from local development to production operations.

## Every org gets its own provider workflow

Jive is complementary to chat clients, editors, and agent frameworks (such as Claude Code, Mastra, or the Vercel AI
SDK): **every organization can expose its own model provider API backed by a Jive workflow** (*Direction / Planned*;
see [Workflows § Jive as a provider](/workflows/#jive-as-a-provider)).

Instead of pointing clients at a generic foundation model and repeatedly pasting org context, tool credentials, and
guardrails, you point them at your organization's Jive endpoint:

- Each organization exposes its own inference endpoint authenticated by the caller's Jive session and scoped to their
  team permissions.
- Incoming messages enter a **default workflow** that pulls in permitted organization state and either handles the
  request directly or dispatches specialized workflows across the company.
- **Proactive automation:** Rather than leaving recurring work in an expensive chat loop forever, the default agent
  actively spots repeatable processes across your organization, suggests structured automations, and helps create
  permanent, versioned workflows—graduating tasks from open-ended prompts into deterministic code.

## Optimizing token spend toward zero and quality toward perfection

A **skill** or ad-hoc prompt is instructions an agent reads: it may follow them, skip a step, or forget them after a
long session, and nothing records whether it did. A **Jive workflow** is a durable, typed process defined in BPMN and
TypeScript. Each step is deterministic code, a lightweight classifier (`decision`), a bounded agent call, a human
approval gate, or another workflow. Triggers (a schedule, a webhook/event, a commit, an incoming chat message) start
it. State is persisted at every step so failures retry cleanly, and every step records duration, tokens, and cost.

This lets an organization automate processes across every domain—engineering, platform ops, customer support, and
finance—while continuously driving down token burn and raising reliability:

- **Deterministic by default:** Everything that can be verified, fetched, matched, or posted in code runs as a `code`
  step at zero token cost.
- **Small classifiers at routing forks:** Lightweight `decision` steps handle routine vs. high-risk classification
  without invoking a frontier model.
- **Bounded models only where judgment matters:** Frontier agents run only on the branches that genuinely need
  synthesis or reasoning, under strict budgets and scoped resource grants.
- **Never repeat the same correction twice:** When a workflow produces the wrong result, you fix the step that caused
  it—or let skill refinement and diagram comment-answering tighten the remaining fuzzy steps—so every future run
  inherits the fix permanently instead of relying on repeated prompt steering.

*Built today:* `@jive-sh/workflow-platform`, `jive-abstract-agentic-workflow`, `jive-abstract-organization` (which
mounts workflows directly into the organization's Convex deployment), and interactive activity diagrams
([Workflows](/workflows/)).

## Security by design: Convex component isolation without laptop or CI credentials

Most engineering teams scatter API keys, SSH keys, cloud tokens, and `.env` files across developer laptops and
repository settings—and hesitate to install third-party automations because any plugin can read the whole app's
database and environment variables.

Jive solves both internal access control and third-party code trust at the architecture layer:

- **Hard isolation through Convex components.** Every connector and workflow mounts inside its own isolated Convex
  component with private tables and storage. Code written by one author cannot read another component's state or
  credentials—only explicitly wired, typed capability interfaces cross the boundary.
- **Credentials stay sealed inside the organization.** Every outside system credential lives sealed inside its owning
  Convex connector and keychain—never on a developer's machine and never in repository secrets. People sign in with a
  passkey, pipelines sign in with GitHub OIDC, and compute workers receive short-lived, workflow-scoped sessions
  ([Sessions](/server/sessions/), [Credentials for pipelines](/resources/credentials/)).
- **Join a team, inherit everything you need.** Resource permissions and organization capabilities are declared on
  teams in TypeScript ([Organizations & Teams](/organizations/)). Adding someone to a team in the organization's
  database immediately grants every repository, registry, observability, and compute permission that team holds—with
  zero local secret setup. Removing them revokes access immediately.

## A first look

A package gets its whole pipeline by extending an abstraction. Here an npm library extends `jive-abstract-library`: its
six CI/CD scripts call the abstraction's CLI, and its `jive` block holds the library's own settings.

```json
{
  "name": "@my-scope/my-library",
  "scripts": {
    "jive:cicd:build:plan": "jive-library cicd build-plan",
    "jive:cicd:build": "jive-library cicd build",
    "jive:cicd:audit": "jive-library cicd audit",
    "jive:cicd:deploy:plan": "jive-library cicd deploy-plan",
    "jive:cicd:upload-artifacts": "jive-library cicd upload-artifacts",
    "jive:cicd:deploy": "jive-library cicd deploy"
  },
  "jive": {
    "library": { "daemons": [], "copy": ["README.md"] }
  }
}
```

The repository's only CI file is a standard `.github/workflows/pipeline.yml` that calls Jive's shared pipeline.
Each push to `main` builds, tests, and publishes the library to npm, skipping the publish when the version is already
there ([CI/CD hooks](/packages/cicd/)). Its `tsconfig.json` is one line, `{ "extends": "jive-abstract-library/tsconfig.json" }`,
which applies the strict checks every package built with the abstraction shares ([Abstractions](/packages/abstracts/)).

## Agents and workflows in the cloud

An automated workflow shouldn't stop when its author closes a laptop. Compute is a resource provider like any other
(`jive-resource-provider-compute`, implemented by connectors such as `jive-connector-digitalocean`): an organization
provisions ephemeral workers from its compute provider and hands each worker a short-lived, workflow-scoped session
beside a person's passkey and a pipeline's GitHub OIDC identity ([Sessions](/server/sessions/)).

## Build in the open: a meritocratic marketplace for workflows, connectors, and abstractions

Everything in Jive is an open-source npm package, and **every kind of package is itself a package**: an *abstraction*,
`jive-abstract-<kind>`, implements the six CI/CD hooks for that kind, owns the config schema an extending package fills
in, and scaffolds new packages of the kind. Kinds built today include `jive-abstract-abstraction` (abstractions
themselves), `jive-abstract-library` (npm libraries and CLIs), `jive-abstract-organization` (an organization's Convex
server and IaC), `jive-abstract-backend-convex` (Convex backends), `jive-abstract-backend-cloudflare` (Cloudflare
Workers and D1 backends), `jive-abstract-app-expo` (Expo apps), `jive-abstract-app-cloudflare-pages` and
`jive-abstract-app-github-pages` (static sites on Cloudflare Pages and GitHub Pages), `jive-abstract-connector`,
`jive-abstract-resource-provider`, and `jive-abstract-agentic-workflow` ([Abstractions](/packages/abstracts/)).

**Resources** follow the same contract/implementation split. A **resource provider** defines one vendor-agnostic kind
of outside system (`git-host`, `package-registry`, `compute`, `observability`, `static-site-host`, `task-board`,
`domain-host`, `classifier`, `workpool`) and its typed resource IDs and operations. A **connector** (`github`, `npm`,
`digitalocean`, `maple`, `cloudflare`, `convex`, `jira`, `typesafe`) implements that contract as an isolated Convex
component. Workflows and packages declare only the resource provider they need, so an organization can swap vendors
without rewriting workflows ([Connectors](/resources/providers/)).

Because every workflow and connector is open source and isolated by Convex components, domain experts across
engineering, security, support, and finance can collaborate in the open to encode best practices once—and a
**meritocratic marketplace** lets the creators of the most useful, widely adopted workflows and connectors earn
directly for their expertise.

## No monorepo needed

Jive began as a way to make independent repositories work like a monorepo. Each package keeps its own repository,
version, and pipeline, and Jive supplies what a monorepo would:

- **One checkout for local work:** `jive init` makes the git repository you are in a workspace and makes every
  repository in it, its submodules included, sign and push the same way, and `jive load` adds repositories to it as
  submodules at `packages/<package name>` ([Workspace layout](/cli/#workspace-layout)). The packages in it are linked to
  each other, so each one runs its workspace dependencies from their checkouts while its own lockfile and CI stay as
  they are ([Workspace links](/cli/#workspace-links)).
- **One way to ship:** every repository runs the same pipeline through its abstraction.
- **Resources instead of shared code:** a package declares the resources it needs and the organization's providers
  supply them, so nothing has to live in the same repository to work together.

## Dependency orchestration across independent packages

Splitting code across independent repositories usually creates a painful dependency problem: stale versions, broken
lockfiles, and cascading manual bump PRs. Jive treats dependency management as first-class platform infrastructure:

- **Automated pinning:** packages pin exact dependency versions so every build is reproducible and audited against a
  known dependency graph.
- **Tracked lockfile preparation:** an organization's Convex server coordinates adding and updating connectors,
  workflows, and packages—preparing clean lockfiles through its git host connector and verifying them in CI before
  deploying.
- **Coordinated updates (Brazil & Version Sets):** Jive borrows from Amazon's internal **Brazil** system
  ([gist, 2017](https://gist.github.com/terabyte/15a2d3d407285b8b5a0a7964dd6283b0),
  [ByteByteGo's guide](https://bytebytego.com/guides/how-does-amazon-build-system-work/)):
  - code is broken into **packages**, each team owning its own repositories;
  - a **version set** is a pinned set of package versions known to be consistent together, built and tested as a whole
    before it is promoted;
  - a default version set (**live**) receives new publishes while teams can keep their own version sets so no team is
    blocked by another's builds;
  - minor versions are non-breaking, and major versions are picked up intentionally.

Today each package pins exact versions and organization servers already track automated dependency additions and
lockfile preparation; full multi-package **version sets** are *planned*.

## Next

- Read [Organizations & Teams](/organizations/) to see how connectors, resource providers, resource groups, and team
  permissions are declared in TypeScript and enforced by the organization's own server.
- Explore [Workflows](/workflows/) for BPMN compilation, graph engineering, and live activity views.
- Browse the [API reference](/reference/) for every contract Jive's packages, CLI, daemon, and server agree on.
