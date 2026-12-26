---
title: Provisioning
description: Setting up wired resources on organization deploy, and making sure a resource exists from a deploy job or terminal.
---

In the target architecture decided on 2026-12-26, cross-resource setup—such as creating a package on a registry and
registering trusted publishing for its repository—runs when the **organization deploys**, via the resource type's
`setup` operation on the bound connector. Today's shipped `jive provision` command still provisions resources from a
deploy job or a person's terminal idempotently: a resource that already exists comes back `ready`.

## Organization-side wiring and `setup` on deploy

**Decided** (Alex, 2026-12-26; not yet built):

1. **Repositories declare only generic resources.** A repository lists the generic resources it deploys to or uses in
   `package.json`—by `<resource-provider>` and resource type, with no connector names, no account IDs, and no CI
   manifest `selectors`.
2. **Organizations wire resources to connectors.** An organization (`jive-abstract-organization`) declares its
   repositories and workflows and wires each declared resource to a specific installed connector and account
   (`<connector>.<id>`), falling back to the organization's default connector for that `<resource-provider>` when no
   explicit binding is configured.
3. **Resource types define `setup` for wired references.** A resource type can define a `setup` operation that takes
   another resource reference. When the organization deploys, it runs `setup` on the bound connector for each wired
   resource. For example, wiring a `package-registry.package` resource to a `git-host.repository` resource calls
   `setup` on the bound `package-registry` connector at organization deploy time—creating the package and registering
   trusted publishing before package CI runs, rather than during package CI.
4. **Abstracts stay registry- and vendor-independent.** Package abstracts such as `jive-abstract-library` contain no
   registry-specific provisioning code or hardcoded npm assumptions; they speak only to `package-registry.package`
   through `@jive-sh/jive`.

See [Connectors](/resources/providers/#organization-boundary-current-implementation-vs-target) for
`jive-abstract-organization`'s strict target boundary and the shipped modules marked as legacy deviations.

## The CLI (`jive provision`)

**Decided** (Alex, 2026-11-04): "For provision, shouldn't kind be any kind of resource? And then the resource's
creation args need to be supplied. If we're adding a resource provider, both the resource provider and the type of
resource on that provider must be supplied."

```sh
jive provision <provider kind> <resource type> <name>
jive provision package-registry package @my-scope/some-package
```

- `<provider kind>` completes from the providers of the organization’s connectors, and `<resource type>` from the
  types that provider defines.
- **Proposed:** the creation arguments come from the package's `package.json`, under
  `jive.resources.<provider kind>.<resource type>.<name>`. A flag per argument, generated from the resource type's
  schema, overrides them.

**Built** today: `jive provision <kind> <name>`. The instance is `--instance '<json>'`, else
`./package.json`'s `jive.resources.<kind>.<name>`, else `{ "name": <name> }`
([program.ts](https://github.com/jive-sh/jive/blob/a679459/src/program.ts#L225-L324)). While the server answers that
another deploy is provisioning the same instance, it asks again for up to 10 minutes
([provisioning](https://github.com/jive-sh/jive/blob/a679459/src/modules/provisioning/impl.ts#L26-L45)). It prints the
instance's outputs as one JSON object on stdout, `{}` for a kind with none, and every other line on stderr, so a
deploy hook reads them through a pipe. Outputs may be secret: a hook keeps them out of its log.

### Who may ask

**Decided** (Alex, 2026-11-29): "I've told you 1k+ times that jive provision APIs take a session token or a pipeline
OIDC token." **Built** for every kind, in jive 0.17.0 and the server's 0.25.0:

- **A deploy job** runs `jive login --cicd`, which trades its OIDC token for a pipeline session, then `jive provision`.
  Its own claims say which repository and environment it is. For an npm package it must run on a protected branch or
  tag. For a Convex server it needs no protection, since GitHub protects no branch of a private repository on a free
  plan: it must be the deploy job of Jive's shared pipeline, on main, after a push or a manual run.
- **A person** runs `jive provision` anywhere else. `jive-daemon` asks with their session, so the token never leaves it,
  and they name the pipeline that will use the resource:

  ```sh
  jive provision convex-deployment my-org --repository my-org/my-org-organization | <program that uses it>
  jive provision connector-package-registry @my-scope/some-package --repository my-org/some-package --environment latest | cat
  ```

  The repository must be registered to an organization whose record names their account as its owner. A repository
  registered to none and one of another account's organization are refused with the same words. Everything after that is
  decided as it is for a deploy job: which server the repository may deploy to, what it is bound to, and what a key may
  be minted for.

Outside a deploy job the outputs go only to a pipe. With standard output a terminal, a file or a socket, `jive provision`
asks nothing and exits 1. A pipe is all jive can see: an agent's shell tool, a script's capture or a CI step is often
one too, and then the credential lands in its transcript or log, so name the program that reads it.

**What a person's session can do:** get a deploy key, good for one hour, for an organization their account owns. Whoever
holds that session can deploy code to the organization's server, and the code stays after the key expires. A person gets
no connector's credential, no organization's npm token and, since the server's 0.27.0, no self-hosted server's admin key;
those go only to a deploy job.

Two kinds are built:

| Kind | Instance | Outputs | Implementation |
| --- | --- | --- | --- |
| `connector-package-registry` | `{ "packageName": "@scope/name" }` | none | `jive-connector-npm`: the package on npm, with a trusted publisher for the pipeline's workflow and environment |
| `convex-deployment` | `{ "name": "<organization>" }` | `hosting`, `url`, and `deployKey` (managed) or, to a deploy job only, `adminKey` (self-hosted) | Built into `@jive-sh/server`: the organization's own Convex server, bound to one repository; the deploy key can push code and run functions, expires after an hour and is stored nowhere |

An organization's Convex app deploys with `convex-deployment`: its deploy hook runs
`jive provision convex-deployment <name>`, then `convex deploy` with `CONVEX_DEPLOY_KEY` set to the printed
`deployKey`, so only Jive's server holds a Convex credential.

## The server call

**Current implementation vs target:**

- **Target (Decided, 2026-12-26):** Cross-resource provisioning and wiring run on the organization's own Convex server
  when the organization deploys. The organization resolves each wired resource to its bound `<connector>.<id>` (or the
  organization's default connector for that `<resource-provider>`) and invokes the resource type's `setup` operation on
  that connector with the referenced resource (for example, `package-registry.package` wired to `git-host.repository`).
  Repositories never select a connector or run provider-specific package setup during package CI.
- **Proposed shape** for direct on-demand `provision` calls:

```ts
provision({
  sessionToken: string,
  providerKind: string,   // "package-registry"
  resourceType: string,   // "package"
  args: unknown,          // checked against the resource type's schema
}) → { status: "ready"; resourceId: string; resource: unknown }
   | { status: "inProgress"; retryAfterSeconds: number }
   | { status: "personNeeded"; reason: string; url: string }
   | { status: "refused"; reason: string }
```

The server that holds the organization's connectors finds that organization's implementation of the provider kind and
its connected credential. That server is the organization's own
([How an organization adds a connector](/resources/connect/#how-an-organization-adds-a-connector)), and Jive's main
server today. Then it calls the component's `<resource type>.ensure` (or `setup` on organization deploy) with the
arguments, the caller, and the credential.

**Built** today:

- On `@jive-sh/server`: `provision({ sessionToken, kind, instance, pipeline? })`, for kinds
  `connector-package-registry` and `convex-deployment`. `pipeline` is `{ repository: { owner, name }, environment? }`:
  a person must name it, and a deploy job that names one is refused. A `ready` answer carries `outputs` when the kind
  has any ([provision.ts](https://github.com/jive-sh/server/blob/40ae14e/convex/provision.ts#L17-L37)).
  `packages:provision` is its older form for npm packages, which `jive-abstract-library`'s deploy currently calls.
- On `jive-abstract-organization` (`0.33.2`):
  [`app/connectors/npm-provision.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/849f1210cc678a6a39ec7440db1b00fc2abcf946/app/connectors/npm-provision.ts)
  exposes a CI-time `/ci/package-registry/provision` route hardcoded to `npm`. This route is a **legacy deviation being
  removed** in favor of generic resource `setup` during organization deploy.
