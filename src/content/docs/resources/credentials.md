---
title: Credentials for pipelines
description: How a deploy job gets an organization's connector credential, such as its npm token, without a secret in its repository.
---

A package's deploy needs a credential for the outside system it publishes to: an npm token for a library. Jive holds
each organization's credential once. The shared pipeline's deploy job asks Jive for it, and Jive decides from the job's
GitHub Actions ID token whether to hand it over. So no repository keeps a connector secret of its own.

Today Jive's main server holds the npm connector and its token, and it checks the job's ID token. In the design decided
on 2026-12-02, connectors run in the organization's own server, which checks its own repositories' ID tokens and lets
their jobs call its connectors
([How an organization adds a connector](/resources/connect/#how-an-organization-adds-a-connector)).

**Decided** (Alex, 2026-11-29): "we need to work towards a jive api which venda the right connector tokens to the
asking pipeline based on the pipeline step permissions from the OIDC token because it's not sustainable for me to
continually mint new npm tokens." **Built** for npm in `@jive-sh/server` 0.18.0 and jive-sh/jive's pipeline
(jive 0.15.1).

## What a deploy job does

1. The deploy job's Setup Secrets step receives the deploy task's `requiredSecrets` list from `jive:cicd:deploy:plan`.
   Each secret the repository sets comes from the repository. The step asks Jive for every other one
   ([setup-secrets.ts](https://github.com/jive-sh/jive/blob/80babab83fe1ef013ebd2391dde69a7e9a268de9/.github/actions/setup-secrets/setup-secrets.ts)).
2. The job requests a GitHub Actions ID token with audience `https://api.jive.sh` and signs in with it
   (`pipelineSessions:signIn`, [Sessions](/server/sessions/#signing-a-pipeline-in)).
3. It calls `connectorCredentials:issue` with its session and the variables it needs:

   ```json
   { "sessionToken": "jive_…", "variables": ["NPM_TOKEN"] }
   ```

   Jive answers with each variable it hands over and each one it refuses, with why:

   ```json
   { "issued": { "NPM_TOKEN": "…" }, "refused": [] }
   ```

4. The step masks each value in the job's log and puts it in the job's environment, and `jive:cicd:deploy` publishes
   with it. A deploy job still missing a required secret fails before deploying, naming Jive's reason. The `build` and
   `assemble` jobs never ask.

## Who may hold a credential

Jive decides from the job's own claims, never from what the repository says
([connectorPermissions.ts](https://github.com/jive-sh/server/blob/1650e7239e72afbc868f8f3516726c46d7ab6e80/convex/model/connectorPermissions.ts)).
npm's token goes only to a job that:

| Claim | Must be | Refuses |
| --- | --- | --- |
| `job_workflow_ref` | `jive-sh/jive/.github/workflows/reusable-pipeline.yml@refs/heads/main` | The repository's own workflow, and the shared pipeline at any other branch |
| `ref` | `refs/heads/main`, the default branch by Jive's convention | Any other branch, and tags |
| `event_name` | `push` or `workflow_dispatch` | A fork's pull request, and `pull_request_target` |
| `environment` | Present: only the deploy job runs in one | The `build` and `assemble` jobs |
| `repository_owner_id` | The GitHub account an organization registered with Jive is bound to, or a repository registered by hand | Every other repository |

A repository of a bound GitHub organization joins that organization the first time its pipeline signs in, so a new
repository needs no setup. The GitHub organization `jive-sh` is bound to the Jive organization `jive-sh`.

The deploy job still runs the package's own deploy hook. So someone who can write to the repository can read the
credential in that job, as they could read a repository secret before. The rules keep it from every other job and
every other repository.

## npm

There are two npm credential paths during the transition to organization-owned connectors:

- **Organization server path (`jive-connector-npm` 0.3.0+ on `jive-abstract-organization` 0.33.0+).** Each organization
  installs `jive-connector-npm` on its own Convex server and registers its organization P-256 passkey (`keys:*`) on
  npm's 2FA settings page using the v1 deep-link and Jive app OS Passkey Provider flow
  ([Organization passkey setup](/resources/connect/#organization-passkey-setup-v1)). On deploy,
  `connectors:configurePasskeySigners` lets the npm connector sign npm's WebAuthn 2FA challenges with that passkey, for
  `www.npmjs.com` and no other site. For publishing,
  a verified deploy job exchanges its GitHub Actions ID token (audience `npm:registry.npmjs.org`) through
  `connection.issue` for a short-lived, per-package `NPM_TOKEN` via npm trusted publishing. Under the 2026-12-26
  organization-wiring decision ([Provisioning](/resources/provision/#organization-side-wiring-and-setup-on-deploy)),
  wiring a repository's `package-registry.package` resource to its `git-host.repository` resource calls `setup` on the
  bound connector at **organization deploy time**—creating the package and registering trusted publishing then, rather
  than during package CI—so `jive-abstract-library` stays registry-independent and speaks only to
  `package-registry.package` via `@jive-sh/jive`. The CI-time `/ci/package-registry/provision` route currently shipped
  in `jive-abstract-organization`'s
  [`app/connectors/npm-provision.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/849f1210cc678a6a39ec7440db1b00fc2abcf946/app/connectors/npm-provision.ts)
  is a legacy deviation being removed. Central-server org passkey
  endpoints (`signingPasskey`, `accountKeys.orgKeychain`, `POST /org-passkey/npm`) are retired
  ([jive-sh/server#7](https://github.com/jive-sh/server/pull/7)), and the manual "Approve on npm" / 5-minute 2FA skip UI
  is retired ([jive-sh/app#13](https://github.com/jive-sh/app/pull/13)). Live provider-side verification of the
  organization's `credentialId` on npm and Cloudflare challenge verification are tracked in
  [jive-sh/jive-connector-npm#5](https://github.com/jive-sh/jive-connector-npm/issues/5).
- **Legacy central-server path (`connectorCredentials:issue` on `@jive-sh/server`).** For repositories not yet migrated
  to organization-server trusted publishing, `@jive-sh/server` still hands over the organization's stored `NPM_TOKEN`
  to qualifying deploy jobs on `main`. For `jive-sh`, that token comes from `@jive-sh/server`'s own `NPM_TOKEN` deploy
  secret; npm plans to remove direct publishing with 2FA-bypassing tokens in January 2027
  ([about access tokens](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated)).

## GitHub Pages

**Built** (`jive-resource-provider-static-site-host` `0.3.0+`, `jive-connector-github` `0.11.0+`, and
`jive-abstract-app-github-pages` `0.8.0+`). GitHub Pages is a system where Jive issues no credential at all: the
connector performs the write itself. A static site's repository keeps no `GH_PAGES_DEPLOY_TOKEN` or other deploy
secret, the shared pipeline stays at `contents: read` and `id-token: write`, and the deploy job never holds a deploy
key, GitHub token or other credential that writes to GitHub.

During `jive:cicd:deploy`, `jive-abstract-app-github-pages` runs
`jive org <owner> on static-site-host.site <action>` for `publishedFiles`, `stageFiles`, `publish` and `publication`.
The command line signs in to the organization's own server with the job's GitHub Actions ID token and calls each action
through `POST /ci/connectors/on`. The organization's GitHub connector, holding the sealed GitHub sign-in, writes the
files to `gh-pages` itself:

- A deploy job (`repository:<id>`) publishes only under the organization's `publish` grant on its own site, pinned to
  the repository's GitHub ID.
- A pull request's or a build's job (`ci-job:<id>`) is refused every write, whatever it was granted.
- A publish never changes the site's `CNAME`; changing the domain takes `administer`.

The steps, operations and limits: [Static site publishing](/resources/providers/#static-site-publishing-github-pages).
`jive-connector-github` 0.9.x and 0.10.x issued an SSH deploy key through `POST /ci/connectors/issue` instead; starting
in 0.11.0 it no longer does, and its `connection.issue` refuses every grant.

## Next connectors

**Proposed**, not built. Each is one module implementing the `Connector` interface Jive's main server has today
([connectors.ts](https://github.com/jive-sh/server/blob/1650e7239e72afbc868f8f3516726c46d7ab6e80/convex/model/connectors.ts)): the variables it
provides, its permission rule and how it reads the organization's credential. Under the 2026-12-02 design these modules
go with the connectors, into the organization's own server. The pipeline needs no change.

| Connector | Variable | Replaces |
| --- | --- | --- |
| Cloudflare | `CLOUDFLARE_API_TOKEN` | The one-hour OAuth access token kept as a repository secret of `jive-sh/skill-sync-service`; the organization's server would refresh it ([Connecting an account](/resources/connect/)) |
| Expo | `EXPO_TOKEN` | The Expo token in each app repository |
