---
title: Provisioning
description: Making sure a resource exists, from a deploy job or a person's terminal.
---

`jive provision <kind> <name>` makes sure one resource exists. A deploy can repeat the request on every run.
An existing resource must still meet the deployment requirements. For example, npm provisioning checks
the repository's trusted publisher even when the package exists. The CLI v2 preview has separate
[named resource commands](#organization-resources).

## The CLI

Keep `jive provision <kind> <name>` in existing deploy hooks. The CLI reads the instance from `--instance '<json>'`,
then `jive.resources.<kind>.<name>` in `./package.json` if the flag is absent. If neither supplies an instance,
the default is `{ "packageName": "<name>" }` for `connector-package-registry` and `{ "name": "<name>" }` for
`convex-deployment`. See [how the CLI selects the instance](https://github.com/jive-sh/jive/blob/6a7edbdd19e04e827f8da14dd75cd2764f5526f8/src/program.ts#L309-L404).

The command prints one JSON object on stdout, `{}` when there are no outputs. Logs go to stderr. If another
deploy is provisioning the same instance, the CLI retries for up to ten minutes. **Treat stdout as secret.**
Pipe it directly to the program that consumes the result. Don't echo it, send it through `cat` or `tee`, or
capture it in a transcript.

### Who may ask

- **Convex deploy job.** The pinned deploy hook runs `jive login --cicd` and captures the output of
  `jive provision convex-deployment acme`. The job's GitHub identity determines the repository and environment.
  Omit `--repository` and `--environment`. The deployment requires the shared pipeline's deploy job on `main`
  after a push or manual run.
- **npm publishing job.** With [direct npm provisioning](https://github.com/jive-sh/jive/blob/6a7edbdd19e04e827f8da14dd75cd2764f5526f8/src/modules/provisioning/impl.ts#L63-L89),
  `jive provision connector-package-registry @team/site` uses GitHub Actions OIDC directly with the organization's
  server. It requires the repository's configured npm connection and existing publish permission. Omit
  `--repository` and `--environment`. If an older directory needs the organization's name and it differs from the
  GitHub owner, set `JIVE_ORGANIZATION` to the Jive organization name. Keep the existing sign-in step for hooks
  pinned to a CLI that requires one.
- **Organization owner.** For personal Convex provisioning, supply `--repository <owner>/<repo>` for the
  registered pipeline repository. `--environment <name>` goes only with `--repository` when the kind needs it.
  The installed CLI asks `jive-daemon` to use your session. The server checks current ownership. The CLI refuses
  a terminal, file or socket as stdout. A pipe can still lead to a log, so check what reads it. Personal sessions
  cannot use the CLI's direct npm publishing path.

An owner's personal session can obtain a one-hour deploy key for a managed server. Code deployed with
the key stays on the server after the key expires. Personal provisioning excludes connector credentials,
organization npm tokens and self-hosted server admin keys.

### Instance inputs and outputs

| Kind | Instance | Outputs | Implementation |
| --- | --- | --- | --- |
| `connector-package-registry` | `{ "packageName": "@scope/name" }` | none | The npm connector registers the package and trusted publisher for the pipeline workflow and environment |
| `convex-deployment` | `{ "name": "<organization>" }` | `hosting`, `url`, and `deployKey` (managed) or, to a deploy job only, `adminKey` (self-hosted) | Built into `@jive-sh/server`: the organization's own Convex server, bound to one repository; the deploy key can push code and run functions, expires after an hour and is stored nowhere |

The organization's deploy hook reads the JSON privately, masks the key in CI and passes it to `convex deploy`
as `CONVEX_DEPLOY_KEY`.

## Organization resources

In the [CLI v2 preview](/cli/#manage-connectors-and-use-named-resources), a signed-in member can use a resource
that the organization publishes by name. The standard template publishes none. Each name must identify one
resource instance on one connection. The organization can explicitly publish a workflow's binding.
That gives you no new permissions. You cannot use the workflow's or a CI job's permissions.

The connection must be current and have the resource type enabled. On each call, the connector checks
whether it can reach the instance and whether you may perform the operation. The CLI never switches
accounts after a refusal. The [account an owner selects for CI](/resources/connect/#manage-connectors-from-the-cli)
does not change your resource binding or permissions.

For example, suppose `acme` publishes `git-host.site` for the GitHub repository `team/web`. The organization
must declare the host and the permanent IDs of the repository and its owner. Your account must already
have `read` permission for that repository on the assigned connection.

```sh
jive org acme resource git-host.site get
```

The CLI rechecks the binding and both IDs before printing the result. Here `organization` is the GitHub
owner. The Jive organization is `acme`.

```json
{"id":"team/web","organization":"Team","name":"Web","immutableId":"42","ownerImmutableId":"17"}
```

The managed deployment must report version 1 support for `Index` on `namedResources:index` and the matching
operation on `namedResources:call`. The CLI and the organization must both recognize the provider and resource type.

| Operation on `namedResources:call` | What you can request |
| --- | --- |
| `GetRepository` | Only `get` for a Git repository. It takes no arguments. |
| `Operation` | For a Git host organization, `get` requires `read`. For a static site, `get` requires `publish`. Both types require `administer` for `create`, `update` and `remove`. The connector must implement the operation. |
| `Provision` | The provider must declare `provision` with `idempotent: true` for the bound instance. The unreleased static site provider declares this operation for `site`. |

Pass operation arguments as one JSON object with `--input`. The default is `{}`. Use `spec` for `create`
and `changes` for `update`. The request must keep the bound resource ID. Never include credentials
or override the caller, connection or resource ID.
Keep [npm publishing jobs](#who-may-ask) on their existing provisioning path.

### GitHub Pages

The [CLI v2 preview command](/cli/#provision-a-github-pages-site) uses `site.provision` to make sure a site
exists. It leaves an existing site's publishing source and custom domain unchanged. The CLI excludes `list`,
`publish` and `publication` for sites.

New sites use GitHub Actions as their publishing source. If your deployment uses Jive's branch-based
publisher, it requires the root of the `gh-pages` branch as the source. Provisioning alone leaves
that publisher unavailable on a new site.

The organization must bind the resource name to one site ID (`<owner>/<repo>`) and one `jive-connector-github`
connection with sites enabled. Your account must already have `administer` permission for that site on that connection.
The GitHub connector rejects site provisioning with a grant tied to an immutable repository ID.

The frozen dependencies `jive-abstract-resource-provider-static-site-host@0.1.0` and
`jive-connector-github@0.4.1` lack `site.provision`. With those versions, Tab omits `provision` and the
CLI rejects it if you type it. Jive never substitutes `create` or `jive provision <kind> <name>`.

## The server call

For the session-based path, `provision({ sessionToken, kind, instance, pipeline? })` accepts a named pipeline
from a person and rejects it from a job. A `ready` answer carries `outputs` when the kind has any
([server implementation](https://github.com/jive-sh/server/blob/40ae14e9aa9bf6cf4cac4b8a3b0e022905cc6b73/convex/provision.ts#L17-L37)).
Older npm hooks may use `packages:provision`. Keep their pinned [deployment contract](/packages/cicd/#cli-compatibility).
