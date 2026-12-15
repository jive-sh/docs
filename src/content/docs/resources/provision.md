---
title: Provisioning
description: Making sure a resource exists, from a deploy job or a person's terminal.
---

`provision` makes sure one resource exists. It is idempotent: a deploy calls it every run, and a resource that
already exists comes back `ready`.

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

**Pending in CLI v2.** The [organization commands](/cli/#pending-organization-commands) select a named
resource with `<provider>.<resource-name>`. For example, `jive org acme resource package-registry.widget provision`
would ensure that Acme's `widget` resource exists. An operation can take `--input '<json>'`. Never put credentials
in command arguments. Which connection serves a resource with multiple eligible accounts is still open.

## The server call

For the session-based path, `provision({ sessionToken, kind, instance, pipeline? })` accepts a named pipeline
from a person and rejects it from a job. A `ready` answer carries `outputs` when the kind has any
([server implementation](https://github.com/jive-sh/server/blob/40ae14e9aa9bf6cf4cac4b8a3b0e022905cc6b73/convex/provision.ts#L17-L37)).
Older npm hooks may use `packages:provision`. Keep their pinned [deployment contract](/packages/cicd/#cli-compatibility).
