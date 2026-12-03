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

1. The deploy job's Setup Secrets step reads `jive.cicd.requiredSecrets` from `package.json`. Each secret the repository
   sets comes from the repository. The step asks Jive for every other one
   ([setup-secrets.ts](https://github.com/jive-sh/jive/blob/06b9587e27d12d51af8598e14eb79df10a00fce3/.github/actions/setup-secrets/setup-secrets.ts)).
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
   with it. A deploy job still missing a required secret fails before deploying, naming Jive's reason. The build job
   never asks.

## Who may hold a credential

Jive decides from the job's own claims, never from what the repository says
([connectorPermissions.ts](https://github.com/jive-sh/server/blob/1650e7239e72afbc868f8f3516726c46d7ab6e80/convex/model/connectorPermissions.ts)).
npm's token goes only to a job that:

| Claim | Must be | Refuses |
| --- | --- | --- |
| `job_workflow_ref` | `jive-sh/jive/.github/workflows/reusable-pipeline.yml@refs/heads/main` | The repository's own workflow, and the shared pipeline at any other branch |
| `ref` | `refs/heads/main`, the default branch by Jive's convention | Any other branch, and tags |
| `event_name` | `push` or `workflow_dispatch` | A fork's pull request, and `pull_request_target` |
| `environment` | Present: only the deploy job runs in one | The build job |
| `repository_owner_id` | The GitHub account an organization registered with Jive is bound to, or a repository registered by hand | Every other repository |

A repository of a bound GitHub organization joins that organization the first time its pipeline signs in, so a new
repository needs no setup. The GitHub organization `jive-sh` is bound to the Jive organization `jive-sh`.

The deploy job still runs the package's own deploy hook. So someone who can write to the repository can read the
credential in that job, as they could read a repository secret before. The rules keep it from every other job and
every other repository.

## npm

The npm connector hands over the organization's stored npm token. jive-sh's token is the one `@jive-sh/server`'s own
pipeline publishes with. Each deploy of the server stores it from that pipeline's `NPM_TOKEN` secret. So replacing that
one secret, then deploying, replaces the token every jive-sh pipeline gets.

The connector doesn't mint a token per job. npm creates a token only with the account's password and a one-time
password, and refuses a token that bypasses 2FA
([createToken](https://api-docs.npmjs.com/#tag/Tokens/operation/createToken)). npm's trusted publishing would mint a
publish-only token per job, but it doesn't fit yet:
- a trusted publisher can be added only to a package that already exists;
- adding one needs a one-time password;
- npm matches the repository's own `pipeline.yml`, not the shared pipeline
  ([trusted publishers](https://docs.npmjs.com/trusted-publishers#troubleshooting)).

So the stored token's packages and expiry are whatever it was created with, up to 90 days for a read-write token.
Once Jive can answer npm's second factor, the connector mints each job a one-day token for its repository's packages.
npm plans to remove direct publishing with a token that bypasses 2FA in January 2027
([about access tokens](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated)), which needs
the same work.

## Next connectors

**Proposed**, not built. Each is one module implementing the `Connector` interface Jive's main server has today
([connectors.ts](https://github.com/jive-sh/server/blob/1650e7239e72afbc868f8f3516726c46d7ab6e80/convex/model/connectors.ts)): the variables it
provides, its permission rule and how it reads the organization's credential. Under the 2026-12-02 design these modules
go with the connectors, into the organization's own server. The pipeline needs no change.

| Connector | Variable | Replaces |
| --- | --- | --- |
| Cloudflare | `CLOUDFLARE_API_TOKEN` | The one-hour OAuth access token kept as a repository secret of `jive-sh/skill-sync-service`; the organization's server would refresh it ([Connecting an account](/resources/connect/)) |
| Expo | `EXPO_TOKEN` | The Expo token in each app repository |
| GitHub | `GH_PAGES_DEPLOY_TOKEN` | The token a GitHub Pages site's repository keeps so its deploy can push `gh-pages`, which the shared pipeline's `contents: read` can't |
