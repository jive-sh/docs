---
title: Provisioning
description: Making sure a resource exists, from a deploy job or a person's terminal.
---

`provision` makes sure one resource exists. It is idempotent: a deploy calls it every run, and a resource that
already exists comes back `ready`.

## The CLI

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
| `connector-package-registry` | `{ "packageName": "@scope/name" }` | none | `jive-connector-package-registry-npm`: the package on npm, with a trusted publisher for the pipeline's workflow and environment |
| `convex-deployment` | `{ "name": "<organization>" }` | `hosting`, `url`, and `deployKey` (managed) or, to a deploy job only, `adminKey` (self-hosted) | Built into `@jive-sh/server`: the organization's own Convex server, bound to one repository; the deploy key can push code and run functions, expires after an hour and is stored nowhere |

An organization's Convex app deploys with `convex-deployment`: its deploy hook runs
`jive provision convex-deployment <name>`, then `convex deploy` with `CONVEX_DEPLOY_KEY` set to the printed
`deployKey`, so only Jive's server holds a Convex credential.

## The server call

**Proposed** shape:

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
server today. Then it calls the component's `<resource type>.ensure` with the arguments, the caller and the
credential.

**Built** today: `provision({ sessionToken, kind, instance, pipeline? })`, for kinds `connector-package-registry` and
`convex-deployment`. `pipeline` is `{ repository: { owner, name }, environment? }`: a person must name it, and a deploy
job that names one is refused. A `ready` answer carries `outputs` when the kind has any
([provision.ts](https://github.com/jive-sh/server/blob/40ae14e/convex/provision.ts#L17-L37)).
`packages:provision` is its older form for npm packages, which `jive-abstract-library`'s deploy calls.
