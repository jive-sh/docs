---
title: Introduction
description: What Jive is, the five platforms it unifies, how it completes the batteries-included developer toolset, and the ideas it is built on.
---

Think of Jive as what you would get if **Pulumi, Renovate, Nx, Okta, and Bifrost had a baby**.

Jive is a **developer platform** and an **agentic workflow platform** that takes the manual toil out of building,
securing, shipping, and running software—and goes all the way to automating every business process through durable,
typed agentic workflows.

| Inspiration | What Jive brings | Where to read more |
| --- | --- | --- |
| **Pulumi** | Declarative organization & resource IaC in TypeScript: connectors, resource providers, resource groups, and teams validated in CI and reconciled on deploy | [Organizations & Teams](/organizations/), [Provisioning](/resources/provision/) |
| **Renovate** | Dependency orchestration: automated pinning, lockfile preparation, and coordinated updates across independent packages | [Dependency orchestration](#dependency-orchestration-across-independent-packages) |
| **Nx** | Multi-repo workspaces & unified pipelines: keep every package in its own repository while developing in one linked checkout and shipping via shared abstracts | [CLI](/cli/#workspace-layout), [Abstracts](/packages/abstracts/), [CI/CD hooks](/packages/cicd/) |
| **Okta** | Centralized team-based identity, permissions, and org-held credentials: no secrets on developer laptops; joining a team immediately grants the permissions you need | [Organizations & Teams](/organizations/), [Sessions](/server/sessions/), [Credentials](/resources/credentials/) |
| **Bifrost** | Per-org model provider & personalized agent interface: a dedicated model provider API per organization with a default workflow for incoming chat messages | [Every org gets its own personalized agent](#every-org-gets-its-own-personalized-agent), [Workflows](/workflows/) |

Two layers work together:

- **Developer platform:** the `jive` CLI, declarative organization IaC, dependency orchestration, the shared CI/CD
  pipeline every Jive package runs, and resource provisioning that ensures every resource a package needs exists in its
  organization.
- **Agentic workflow platform:** durable, typed workflows of agents and code that run an organization's work—from
  high-level strategy down to operational minutiae. A software factory is one set of workflows, binary decompilation
  another, and a business and its operations another.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/jive-platforms-dark.svg" />
  <img alt="Organization, the outer circle, holding three separate circles: software factory, binary decompilation, and a business and its operations" src="/jive-platforms-light.svg" width="480" />
</picture>

## The missing piece in the developer's toolset

Another way to understand Jive is as **the missing piece in the developer's toolset**—a complementary tool in the same
philosophical line as **Bun** and **Convex**, aiming for streamlined, batteries-included, convention-over-configuration
tools instead of assembling dozens of single-purpose utilities by hand.

Modern stacks have steadily collapsed fragmented tooling into opinionated, cohesive layers:

- **Bun** consolidated the local developer toolchain—package management, installs, runtime, linting, formatting, and
  testing—into one fast, batteries-included tool.
- **Convex** consolidated the application backend and runtime infrastructure—databases, queues, scheduling, reactive
  state, and other backend infra—into one coherent platform.
- **Jive** fills the gap between them: the organizational, delivery, and automation layer that teams still stitch
  together from scattered project templates, hand-written CI YAML, deploy scripts, and ad-hoc access control.

| Concerns | Covered by | What it handles |
| --- | --- | --- |
| Package management & installs | **Bun** | Dependency installation, lockfiles, and package scripts |
| Runtime | **Bun** | Running TypeScript and JavaScript locally and in CI |
| Linting, formatting & testing | **Bun** | Code quality, formatting, and fast test execution |
| Templates | **Jive** | [Abstracts](/packages/abstracts/) that scaffold new packages and own shared config schemas |
| Workflows | **Jive** | Shared [CI/CD pipelines](/packages/cicd/) and durable, typed [agentic workflows](/workflows/) |
| Deploy orchestration | **Jive** | Declarative [resource provisioning](/resources/provision/), dependency pinning, and coordinated rollouts across repositories |
| Authz & access control | **Jive** | Team-based permissions in [organization IaC](/organizations/), passkey/OIDC [sessions](/server/sessions/), and sealed org credentials |
| Databases | **Convex** | Reactive database, schemas, and transactional server functions |
| Queues & other infra | **Convex** | Queues, scheduled jobs, file storage, durable state, and backend infrastructure (including the server every Jive organization runs on) |

Each tool owns its layer under the same convention-over-configuration philosophy—replacing brittle glue code with a
streamlined stack from local development to production operations.

## Security without laptop credentials

Most engineering teams scatter a million API keys, SSH keys, cloud tokens, and `.env` files across developer laptops
and repository settings. Onboarding a new teammate means hunting down which dashboards to invite them to and which
secrets to paste locally; offboarding means hoping you rotated every token they ever touched.

Jive solves both security and configuration at the root:

- **Credentials stay sealed inside the organization.** Every outside system credential lives sealed inside the
  organization's own Convex connectors and keychain, never on a developer's machine and never committed to source
  control. People sign in with a passkey, pipelines sign in with GitHub OIDC, and cloud agents receive a Jive-minted
  session ([Sessions](/server/sessions/), [Credentials for pipelines](/resources/credentials/)).
- **Join a team, inherit everything you need.** Resource permissions and organization capabilities are wired onto teams
  in declarative TypeScript ([Organizations & Teams](/organizations/)). When someone is added to a team in the
  organization's database, they immediately inherit every repository, package registry, compute, and infrastructure
  permission that team holds—with zero local secret setup. Remove them from the team and access stops immediately.

## Every org gets its own personalized agent

Jive is designed so **every organization gets its own personalized agent**, exposed directly as a **model provider API
per organization** (*Direction / Planned*; see [Workflows § Jive as a provider](/workflows/#jive-as-a-provider)).

Instead of pointing your chat interface or editor at a generic foundation model and repeatedly pasting context, tools,
and guardrails, you select your organization's Jive provider endpoint:

- Each organization exposes its own model provider API authenticated by the caller's Jive session and scoped to their
  team permissions.
- Jive defines a **default workflow for incoming chat interface messages**. When a message arrives, that workflow
  interprets the request, pulls in the organization's live state and permitted resources, and either answers directly or
  dispatches specialized sub-workflows across the organization.
- Because the default chat handler is itself an ordinary Jive workflow, an organization can inspect, measure, customize,
  and extend how its agent thinks, delegates, and acts—without losing durability or auditability.

## Automating every business process

A **skill** or ad-hoc prompt is instructions an agent reads: it may follow them, skip a step, or forget them after a
long session, and nothing records whether it did. An **agentic workflow** is a durable, typed process defined in code.
Each step is deterministic code, a bounded agent call, or another workflow. Triggers (a schedule, a commit, an incoming
chat message, a threshold) start it. Its state is saved at every step, so a failed or interrupted step retries cleanly
rather than restarting the whole run. Every step records its start, end, outcome, and cost. What must happen is
enforced by the workflow, not hoped for from the agent.

This lets Jive **automate every business process—from high-level strategy down to the minutiae**:

- **High-level strategy:** recurring planning, roadmap triage, proposal review, and cross-project prioritization
  workflows that synthesize telemetry, issues, and repository state.
- **Day-to-day engineering and operations:** code reviews, doc maintenance, dependency rollouts, incident checks,
  provisioning, and customer support responses.
- **Minutiae:** keeping lockfiles prepared, enforcing compliance checks, answering comments, and maintaining metadata
  across dozens of repositories without human babysitting.

A business process in Jive is "a running, inspectable, maintainable workflow instead of a fragile chain of manual
procedures"
([architecture §3.3](https://github.com/jive-sh/jive/blob/462dff763e8194b412b3c040feeaf9f854b6a3e1/docs/jive_architecture_discussion.md#33-arbitrary-durable-workflows)).
An organization installs such workflows, holds the resource providers they act through, and binds the resources they
declare. *Built, as early versions:* agentic workflows as a package kind (`jive-abstract-agentic-workflow`) and the
organization that installs them (`jive-abstract-organization`), both on npm. How a workflow is drawn and designed, and
what isn't built yet: [Workflows](/workflows/).

## A first look

A package gets its whole pipeline by extending an abstract. Here an npm library extends `jive-abstract-library`: its
six CI/CD scripts call the abstract's CLI, and its `jive` block says where it deploys.

```json
{
  "name": "@my-scope/my-library",
  "scripts": {
    "jive:cicd:get-config": "jive-library cicd get-config",
    "jive:cicd:build": "jive-library cicd build",
    "jive:cicd:audit": "tsc --noEmit -p tsconfig.json && bun test",
    "jive:cicd:deploy:plan": "jive-library cicd deploy-plan",
    "jive:cicd:upload-artifacts": "jive-library cicd upload-artifacts",
    "jive:cicd:deploy": "jive-library cicd deploy"
  },
  "jive": {
    "cicd": {
      "deploy": { "verb": "Publish", "branches": { "main": ["latest"] }, "previews": false, "sequentially": true },
      "runsOnPullRequests": true,
      "runsOn": "ubuntu-latest"
    },
    "library": { "daemons": [], "copy": ["README.md"], "provisionWithJive": null }
  }
}
```

The repository's only CI file is a standard `.github/workflows/pipeline.yml` that calls Jive's shared pipeline.
Each push to `main` builds, tests, and publishes the library to npm, skipping the publish when the version is already
there ([CI/CD hooks](/packages/cicd/)). Its `tsconfig.json` is one line, `{ "extends": "jive-abstract-library/tsconfig.json" }`,
which applies the strict checks every package built with the abstract shares ([Abstracts](/packages/abstracts/)).

## Agents in the cloud

An agentic workflow shouldn't stop when its author closes a laptop. Compute is a resource type like any other: Jive
provisions it from the organization's provider, and hands the workflow running there a session of its own. That
session is one of exactly three ways to get one, beside a person's passkey and a pipeline's GitHub identity
([Sessions](/server/sessions/)). *Planned:* the compute resource type and Jive-minted sessions.

## A marketplace of package kinds

Everything in Jive is an npm package, and **every kind of package is itself a package**: an *abstract*,
`jive-abstract-<kind>`, implements the six CI/CD hooks for that kind, owns the config an extending package fills in,
and scaffolds new packages of the kind. Extending one gives a package a working pipeline with no CI configuration of
its own. Kinds built today include `jive-abstract-library` (npm libraries and CLIs), `jive-abstract-organization` (an
organization's Convex server and IaC), `jive-abstract-backend-convex`, `jive-abstract-app-expo`, and
`jive-abstract-app-github-pages` (static sites served by GitHub Pages). Anyone can publish an abstract, so the set of
kinds grows like a marketplace ([Abstracts](/packages/abstracts/)).

**Resources** are the same idea for what packages use. A **resource provider** is one kind of outside system, such as
a package registry, offering several resource types, such as packages and orgs. A connector implements one or more
providers for a specific system, such as npm. Repositories declare only generic resources in `package.json` (no
connector names, account IDs, or CI manifest `selectors`), and the organization wires them to installed connectors
(`<connector>.<id>`, falling back to the organization's default connector for that `<resource-provider>`). Under the
2026-12-26 design, cross-resource setup—such as wiring `package-registry.package` to `git-host.repository` to create
the package and register trusted publishing—runs via `setup` when the organization deploys, keeping abstracts such as
`jive-abstract-library` registry-independent. Today's shipped deploy hook still runs
`jive provision connector-package-registry @scope/name` during package CI
([Connectors](/resources/providers/), [Provisioning](/resources/provision/)).

## No monorepo needed

Jive began as a way to make independent repositories work like a monorepo. Each package keeps its own repository,
version, and pipeline, and Jive supplies what a monorepo would:

- **One checkout for local work:** `jive init` makes the git repository you are in a workspace and makes every
  repository in it, its submodules included, sign and push the same way, and `jive load` adds repositories to it as
  submodules at `packages/<package name>` ([Workspace layout](/cli/#workspace-layout)). The packages in it are linked to
  each other, so each one runs its workspace dependencies from their checkouts while its own lockfile and CI stay as
  they are ([Workspace links](/cli/#workspace-links)).
- **One way to ship:** every repository runs the same pipeline through its abstract.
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
  permissions are declared in TypeScript and reconciled on deploy.
- Browse the [API reference](/reference/) for every contract Jive's packages, CLI, daemon, and server agree on.
