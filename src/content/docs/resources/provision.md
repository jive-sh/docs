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

- `<provider kind>` completes from the `jive-abstract-resource-provider-*` packages, and `<resource type>` from the
  types that abstract defines.
- **Proposed:** the creation arguments come from the package's `package.json`, under
  `jive.resources.<provider kind>.<resource type>.<name>`. A flag per argument, generated from the resource type's
  schema, overrides them.

**Built** today (jive 0.15.0): `jive provision <kind> <name>`. The instance is `--instance '<json>'`, else
`./package.json`'s `jive.resources.<kind>.<name>`, else `{ "name": <name> }`
([program.ts](https://github.com/jive-sh/jive/blob/6511f20/src/program.ts#L225-L306)). It needs a pipeline session,
so a deploy job runs `jive login --cicd` first. While the server answers that another deploy is provisioning the same
instance, it asks again for up to 10 minutes
([provisioning](https://github.com/jive-sh/jive/blob/6511f20/src/modules/provisioning/impl.ts#L10-L38)). It prints the
instance's outputs as one JSON object on stdout, `{}` for a kind with none, and every other line on stderr, so a
deploy hook reads them through a pipe. Outputs may be secret: a hook keeps them out of its log.

Two kinds are built:

| Kind | Instance | Outputs | Implementation |
| --- | --- | --- | --- |
| `connector-package-registry` | `{ "packageName": "@scope/name" }` | none | `jive-resource-connector-package-registry-npm`: the package on npm, with a trusted publisher for the job's workflow and environment |
| `convex-deployment` | `{ "name": "<project slug>" }` | `url`, `deployKey` | `jive-resource-convex-deployment-cloud`, built into `@jive-sh/server`: a Convex cloud production deployment in Jive's own Convex team, in a project named after the instance, bound to the repository that first provisioned it; the deploy key can push code and run functions, and expires after an hour |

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

The server finds the session's organization, that organization's implementation of the provider kind and its
connected credential. Then it calls the component's `<resource type>.ensure` with the arguments, the caller and the
credential.

**Built** today: `provision({ sessionToken, kind, instance })`, for kinds `connector-package-registry` and `convex-deployment`; a `ready` answer carries `outputs` when the kind has any
([provision.ts](https://github.com/jive-sh/server/blob/926ef3c/convex/provision.ts#L21-L25)).
`packages:provision` is its older form for npm packages, which `jive-abstract-library`'s deploy calls.
