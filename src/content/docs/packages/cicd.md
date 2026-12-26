---
title: CI/CD hooks
description: How any package gets a pipeline from Jive without writing GitHub Actions YAML.
---

**Built.** Every Jive package defines six scripts in its `package.json`, and Jive's shared GitHub Actions pipeline
runs them. Nobody writes Actions YAML for a package; extending an abstract supplies all six.

| Hook | Runs in | Does |
| --- | --- | --- |
| `jive:cicd:get-config` | context job | Prints the package's `jive` block as JSON on stdout |
| `jive:cicd:build` | build job | Builds |
| `jive:cicd:audit` | build job | Typechecks and tests |
| `jive:cicd:deploy:plan` | build job, once per environment | Prints `{"deploy":false}`, or `{"deploy":true,"url":"…"}` |
| `jive:cicd:upload-artifacts` | build job | Hands the build output to the deploy job |
| `jive:cicd:deploy` | deploy job, once per environment | Deploys through `@jive-sh/jive` after `jive login --cicd` (built today: also runs `jive provision`; target: cross-resource `setup` runs on organization deploy) |

Each hook runs as `bun run <name>` with no arguments. Two variables carry its inputs: `JIVE_PIPELINE_CONTEXT` (JSON
describing the run) and `JIVE_DEPLOY_ENVIRONMENT` (the target's name). Anything else the two stdout-parsed hooks
print goes to stderr.

Each secret listed in `jive.cicd.requiredSecrets` reaches the hooks as an environment variable. It comes from the
repository's own secret when the repository sets one. Otherwise the deploy job asks Jive, which hands over an
organization's connector credential, such as `NPM_TOKEN`, only to the shared pipeline's deploy job on `main`
([Credentials for pipelines](/resources/credentials/)). So a package of an organization registered with Jive publishes
to npm with no secret of its own.

The full contract is
[CICD_API.md](https://github.com/jive-sh/jive/blob/462dff763e8194b412b3c040feeaf9f854b6a3e1/CICD_API.md) in the
jive repository; this page summarizes it.

**Decided** (Alex, 2026-12-26): Repositories declare only the generic resources they deploy to or use in `package.json`
(no connector names, no account IDs, and no CI manifest `selectors`). Organizations (`jive-abstract-organization`) wire
each repository's resources to specific connectors/accounts (`<connector>.<id>`, falling back to the default connector
for that `<resource-provider>`) and run resource `setup` operations—such as wiring `package-registry.package` to
`git-host.repository` to create the package and register trusted publishing—when the **organization deploys**, rather
than during package CI. Package abstracts such as `jive-abstract-library` stay completely registry-independent and speak
only to `package-registry.package` through `@jive-sh/jive` ([Provisioning](/resources/provision/)).

**Current implementation:** today's deploy hook still follows the earlier 2026-11-01 design (`jive login --cicd`
followed by `jive provision` / `packages:provision` for npm packages during package CI). The npm-specific CI route
`app/connectors/npm-provision.ts` currently shipped in `jive-abstract-organization` is a legacy deviation being removed
([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).
