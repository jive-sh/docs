---
title: Credentials for pipelines
description: How a deploy job gets an organization's connector credential, such as its npm token, without a secret in its repository.
---

A package's deploy needs a credential for the outside system it publishes to: an npm token for a library. Jive holds
each organization's credential once. The shared pipeline's deploy job asks Jive for it, and Jive decides from the job's
GitHub Actions ID token whether to hand it over. So no repository keeps a connector secret of its own.

Credentials come from two places today:

- **Jive's main server** holds the legacy npm connector and its token, checks the job's ID token, and hands the token to
  the shared pipeline's Setup Secrets step ([What a deploy job does](#what-a-deploy-job-does)).
- **The organization's own server**, where the design decided on 2026-12-02 puts every connector, checks its own
  repositories' ID tokens and lets their jobs call its connectors
  ([How an organization adds a connector](/resources/connect/#how-an-organization-adds-a-connector)). A deploy job asks
  it for a credential scoped to one resource, which a connector's `connection.issue` mints
  ([Credentials an organization's server issues](#credentials-an-organizations-server-issues)), or has the connector do
  the write itself, as static site publishing does.

**Decided** (Alex, 2026-11-29): "we need to work towards a jive api which venda the right connector tokens to the
asking pipeline based on the pipeline step permissions from the OIDC token because it's not sustainable for me to
continually mint new npm tokens." **Built** for npm in `@jive-sh/server` 0.18.0 and jive-sh/jive's pipeline
(jive 0.15.1).

## What a deploy job does

1. The deploy job's Setup Secrets step receives the deploy task's `requiredSecrets` list from `jive:cicd:deploy:plan`.
   Each secret the repository sets comes from the repository. The step asks Jive for every other one
   ([setup-secrets.ts](https://github.com/jive-sh/jive/blob/a358c99c09b760ccc2b803ec15cb1868ea48e2f0/.github/actions/setup-secrets/setup-secrets.ts)).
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
([connectorPermissions.ts](https://github.com/jive-sh/server/blob/b65f37ea060267d5449b874751b0acfdcd597d0b/convex/model/connectorPermissions.ts)).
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
  wiring a repository's `package-registry.package` resource to its `git-host.repository` resource calls
  `packages.setup` on the bound connector at **organization deploy time**—creating the package and registering trusted
  publishing then, rather than during package CI—so `jive-abstract-library` stays registry-independent and speaks only
  to `package-registry.package` via `@jive-sh/jive`. An organization declares the pair under
  `jive.organization.namedResources`, and its deploy runs the setup
  ([Organization-side resource wiring](/resources/providers/#organization-side-resource-wiring-and-setup)). The CI-time
  `/ci/package-registry/provision` route and its `app/connectors/npm-provision.ts` module were removed from
  `jive-abstract-organization` in `0.63.0`. Central-server org passkey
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
Before CLI 0.50.0, the command line sent the job's GitHub Actions ID token with each call to
`POST /ci/connectors/on` on the organization's own server. CLI 0.50.0 needs a job session from `jive login --ci`
first, which the Pages abstractions don't yet start
([Static site publishing](/resources/providers/#static-site-publishing-github-pages)). Either way, the organization's
GitHub connector, holding the sealed GitHub sign-in, writes the files to `gh-pages` itself:

- A deploy job (`repository:<id>`) publishes only under the organization's `publish` grant on its own site, pinned to
  the repository's GitHub ID.
- A pull request's or a build's job (`ci-job:<id>`) is refused every write by released connectors, whatever it was
  granted. On `main`, where the organization checks every permission, it receives only the organization's `ci` grants.
- A publish never changes the site's `CNAME`; changing the domain takes `administer`.

GitHub Pages has no pull request previews, and `jive-abstract-app-github-pages` refuses `previews: true`: a repository
has one GitHub Pages site. The steps, operations and limits:
[Static site publishing (GitHub Pages)](/resources/providers/#static-site-publishing-github-pages).
`jive-connector-github` 0.9.x and 0.10.x issued an SSH deploy key through `POST /ci/connectors/issue` for publishing;
starting in 0.11.0 it no longer does. Its `connection.issue` still refuses `site` `publish`, and issues a GitHub token
only for repository and organization grants
([Credentials an organization's server issues](#credentials-an-organizations-server-issues)).

## Cloudflare Pages

**Built** (`jive-resource-provider-static-site-host` `0.4.0+` for previews, `jive-connector-cloudflare` `0.6.1+`, and
`jive-abstract-app-cloudflare-pages` `0.1.0+`). Cloudflare Pages is also a system where Jive issues no credential to
the job: the organization's Cloudflare connector, holding the sealed Cloudflare sign-in, uploads and deploys the files
itself. A site's repository keeps no `CLOUDFLARE_API_TOKEN`, and the shared pipeline stays at `contents: read` and
`id-token: write`. This site, `docs.jive.sh`, deploys this way with `previews: true`.

- A push or manual run on `main` publishes production with the `publish` permission: `publishedFiles`, `stageFiles`,
  `publish` and `publication`.
- A pull request's job (`ci-job:<id>`) publishes an isolated preview at `https://pr-<number>.<project>.pages.dev/`
  with only the `preview` permission: `stagePreviewFiles`, `publishPreview` and `previewPublication`. `preview` can't
  publish production, and `publishPreview` refuses the production branch.
- Attaching the production custom domain takes `administer` on the site, and pointing its DNS `CNAME` at the Pages
  project takes `write` on the `domain-host.recordSet`. Only a production deploy does either.

For [asset staging](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/README.md#L143-L146),
the connector obtains a short-lived upload token for the Pages project. It uses BLAKE3 asset keys to check
which files Pages needs and uploads only those files. The job receives paths and Git blob SHA-1 values.
The upload token stays with the connector. The `preview` grant allows `stagePreviewFiles`, while production
staging through `stageFiles` requires `publish`.

See [Static site publishing (Cloudflare Pages)](/resources/providers/#static-site-publishing-cloudflare-pages).

## Credentials an organization's server issues

**Built.** A deploy job (`repository:<id>`: the shared pipeline's deploy job on `main` after a push or manual run)
calls `POST /ci/connectors/issue` on its organization's own server with a connection and one resource grant,
`{ resourceType, instance, permission }`. The organization checks the job's grant, and the connector's
`connection.issue` answers for that one resource and refuses `*`. Most connectors mint a new, short-lived credential
and never return the connection's own token. The exception is a
[Convex deployment-key connection](https://github.com/jive-sh/jive-connector-convex/blob/fa6ad291050fd82be3e07a5a02eddafd82229669/README.md#L11-L13):
it returns the stored deployment key itself, with all of that key's permissions and no expiry set by Jive, while a
Convex account connection mints a new key that lasts one hour. A pull request's or a build's job (`ci-job:<id>`) can't
call this route.

| Connector | Grant | Variables | Lasts | What the credential can do |
| --- | --- | --- | --- | --- |
| [`jive-connector-github`](https://github.com/jive-sh/jive-connector-github/blob/ca582fe73a9024fd249883cadc0aae60ed0d2ccd/README.md#what-a-connection-can-do) | `read` or `write-source` on a `git-host.repository`; `administer` on a `git-host.organization` | `GITHUB_TOKEN` | 1 hour | A GitHub App installation token. On a repository grant, it covers only that repository; on an organization grant, every repository the installation reaches in that organization. `read` gives read access to `contents`, `metadata` and `checks`. `write-source` and `administer` give write access to `contents`, `pull_requests` and `issues` and read access to `metadata`. |
| [`jive-connector-cloudflare`](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/README.md#resource-reference) | `deploy` on a `backend-host.deployment` (a Worker name) | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | 5 minutes | A Cloudflare account API token with the Workers Scripts Write and D1 Write permission groups. Cloudflare's account-token policies select an account, not one Worker, so the token can write every Worker and D1 database in the account until it expires. |
| [`jive-connector-convex`](https://github.com/jive-sh/jive-connector-convex/blob/fa6ad291050fd82be3e07a5a02eddafd82229669/README.md) | `deploy` on a `backend-host.server` | `CONVEX_DEPLOY_KEY` | 1 hour on a Convex account connection; no expiry set by Jive on a deployment-key connection | On a Convex account connection, a new key that may only push code to, and run functions on, the organization's recorded production deployment. On a deployment-key connection, the stored key, with all its permissions. |
| [`jive-connector-npm`](https://github.com/jive-sh/jive-connector-npm/blob/cba4158083fc3ea123c0b1dbec15f539a38721ee/README.md) `0.3.0+` | `publish` on a `package-registry.package` | `NPM_TOKEN` | npm's short-lived trusted-publishing token | Publishes that one package ([npm](#npm)). |

- **GitHub.** Only a GitHub App connection (`jive-app` or `custom-app`) issues a token. A personal account connection
  (`individual-account`, OAuth) answers `refused`, because GitHub has no narrower token to give. Without the App's
  private key, the connector answers `unavailable`. Before issuing for a pinned repository grant, the connector checks
  that GitHub still has the pinned immutable ID at `owner/name`, without following a redirect.
- **Cloudflare.** The connector reads back the new token's expiry and permission groups before it returns the token.
  For an unpinned grant, it first creates a minimal placeholder Worker if the named Worker doesn't exist yet; a grant
  pinned to an immutable ID refuses a mismatch and never creates one. The sign-in must have **Account API Token
  Provisioning** turned on
  ([Connect an account](https://github.com/jive-sh/jive-connector-cloudflare/blob/7443c1c6d38ae5ee95e4edcbdfc25f560b9cea86/README.md#connect-an-account)). `jive-abstract-backend-cloudflare`
  (`0.4.2`) deploys this way when the repository sets no Cloudflare token: `jive-sh/skill-sync-service` keeps no
  Cloudflare repository secret and gets a new token for each deploy.
- **Connectors that issue nothing.** `jive-connector-maple`, `jive-connector-jira`, `jive-connector-typesafe` and
  `jive-connector-digitalocean` answer `unavailable` or `refused` for every grant: callers use them through the
  organization's server instead.

`jive-connector-github` `0.26.0`, `jive-connector-cloudflare` `0.11.0` and `jive-connector-convex` `0.9.0` are on
`main`. The latest releases on npm are `0.25.0`, `0.10.0` and `0.8.0`, which issue the same credentials.

## Next connectors

**Proposed**, not built.

| Connector | Variable | Replaces |
| --- | --- | --- |
| Expo | `EXPO_TOKEN` | The Expo token in each app repository |
