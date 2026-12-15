---
title: Introduction
description: What Jive is, and the ideas it is built on.
---

Jive is a **developer platform** and an **agentic workflow platform**. It takes the manual steps out of building,
shipping and running software, and the infrastructure behind it. A few ideas run through all of it:

- **Agents in the cloud** (planned). Agentic workflows run on cloud compute with a session Jive gives them, not on a laptop that
  has to stay on.
- **Composable agentic workflows** (early versions built). A workflow is a package built from steps, and an organization installs the workflows it runs
  ([Workflows](/workflows/)).
- **Minimal configuration.** A package extends an abstract for its kind and gets its pipeline, its config schema and
  its scaffold from it.
- **Composable software.** Packages declare the resources they need instead of sharing code, so independent
  repositories work together without a monorepo.

- **Developer platform:** the `jive` CLI, the CI/CD pipeline every Jive package runs, and resource provisioning,
  which makes sure every resource a package needs exists in its organization.
- **Agentic workflow platform:** workflows of agents and code that run an organization's work. A software factory
  is one set of them, binary decompilation another, a business and its operations another.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/jive-platforms-dark.svg" />
  <img alt="Organization, the outer circle, holding three separate circles: software factory, binary decompilation, and a business and its operations" src="/jive-platforms-light.svg" width="480" />
</picture>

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
Each push to `main` builds, tests and publishes the library to npm, skipping the publish when the version is already
there ([CI/CD hooks](/packages/cicd/)). Its `tsconfig.json` is one line, `{ "extends": "jive-abstract-library/tsconfig.json" }`,
which applies the strict checks every package built with the abstract shares ([Abstracts](/packages/abstracts/)).

## Agentic workflows, not skills

A **skill** is instructions an agent reads: it may follow them, skip a step, or forget them after a long session, and
nothing records whether it did. An **agentic workflow** is a process defined in code. Each step is deterministic code
or a call to an agent for one bounded task. Triggers (a schedule, a commit, a message, a threshold) start it. Its state
is saved at every step, so a failed or interrupted step is retried rather than the whole run. Every step records its
start, end, outcome and cost. What must happen is enforced by the workflow, not hoped for from the agent.

So a business process in Jive is "a running, inspectable, maintainable workflow instead of a fragile chain of manual
procedures"
([architecture §3.3](https://github.com/jive-sh/jive/blob/462dff763e8194b412b3c040feeaf9f854b6a3e1/docs/jive_architecture_discussion.md#33-arbitrary-durable-workflows)).
An organization installs such workflows, holds the resource providers they act through and binds the resources they
declare. *Built, as early versions:* agentic workflows as a package kind (`jive-abstract-agentic-workflow`) and the
organization that installs them (`jive-abstract-organization`), both on npm. How a workflow is drawn and designed, and what isn't
built yet: [Workflows](/workflows/).

## Agents in the cloud

An agentic workflow shouldn't stop when its author closes a laptop. Compute is a resource type like any other: Jive
provisions it from the organization's provider, and hands the workflow running there a session of its own. That
session is one of exactly three ways to get one, beside a person's passkey and a pipeline's GitHub identity
([Sessions](/server/sessions/)). *Planned:* the compute resource type and Jive-minted sessions.

## A marketplace of package kinds

Everything in Jive is an npm package, and **every kind of package is itself a package**: an *abstract*,
`jive-abstract-<kind>`, implements the six CI/CD hooks for that kind, owns the config an extending package fills in,
and scaffolds new packages of the kind. Extending one gives a package a working pipeline with no CI configuration of
its own. Kinds built today include `jive-abstract-library` (npm libraries and CLIs), `jive-abstract-backend-convex`,
`jive-abstract-app-expo` and `jive-abstract-app-github-pages` (static sites served by GitHub Pages). Anyone can publish an abstract, so the set of kinds grows like a marketplace
([Abstracts](/packages/abstracts/)).

**Resources** are the same idea for what packages use. A **resource provider** is one kind of outside system, such as
a package registry, offering several resource types, such as packages and orgs. An implementation is a package for one
system, such as npm. An organization connects accounts through [connectors](/resources/providers/) and chooses which
resources each may manage. For example, a publishing job can run `jive provision connector-package-registry @scope/name`
to make sure its npm package exists. Keep the [deploy hook's provisioning commands](/resources/provision/) when
upgrading the CLI.

## No monorepo needed

Each package keeps its own Git repository, lockfile, version and pipeline. In a Jive workspace you can edit a
library and run an app against that checkout without publishing the library first. [Workspace links](/cli/#workspace-links)
connect the local packages. CI still installs the versions each repository pins.

### Work across organizations

In the [CLI v2 preview](/cli/), sign in once, check which Jive organizations you belong to and inspect a loaded
repository from the workspace root.

```sh
jive user login
jive user whoami
jive org acme workflow list
jive pkg on team site git -- status --short
```

Here `acme` is a Jive organization with a managed server that exposes its workflows. `team/site` is a GitHub
repository in the [workspace](/cli/#workspace-layout). Its owner `team` doesn't tell Jive which organization
or connection to use.

**Pending organization Git access.** With this support, `jive init` sets up Git per repository and
`jive pkg load team site` adds a repository. The [mixed workspace example](/cli/#git-in-a-mixed-workspace)
shows how Jive groups ambiguous choices in one prompt and warns about repositories with no match. Each
connection supplies the Git author and remote through the Git host resource provider. Each organization
uses [one SSH key](/cli/#organization-ssh-keys) across its connections.

If your CLI uses an account key, keep the [existing checkout and deployment commands](/cli/#older-installations-and-ci)
until you can migrate. For [SSH and file signing outside Git](/cli/#choose-an-organization-for-direct-use),
the pending v2 setting `JIVE_SSH_ORG=acme` selects a key only when you omit the path. Git's explicit repository
key takes precedence. Only current organization owners can use the key for direct SSH or file signing.

## What Jive borrows from Brazil and Version Sets

Amazon builds its services with an internal system called **Brazil**, organised around many small repositories rather
than one. Public descriptions of it are second-hand: a former Amazon build-team engineer's account
([gist, 2017](https://gist.github.com/terabyte/15a2d3d407285b8b5a0a7964dd6283b0)) and
[ByteByteGo's guide](https://bytebytego.com/guides/how-does-amazon-build-system-work/). In them:

- code is broken into **packages**, each team owning its own repositories;
- a **version set** is "a list of package versions that are known to be consistent together", and every build runs
  "in a version set";
- a default version set, **live**, is where anyone publishes, and each team keeps its own version set, so "no one team
  is blocked on" another's builds;
- minor versions are non-breaking, and major versions are "picked up by request only".

Jive takes the same shape: independent packages in independent repositories and, *planned*, **version sets**: a pinned
set of package versions known to work together, built and tested as a whole before it is promoted. Today each package
pins the exact versions it builds with.

## Next

The [API reference](/reference/) covers every contract Jive's packages, CLI, daemon, extension and server agree on.
