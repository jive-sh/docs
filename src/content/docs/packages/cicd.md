---
title: CI/CD hooks
description: How any package gets a pipeline from Jive without writing GitHub Actions YAML.
---

Jive's shared GitHub Actions workflow calls six scripts from your package's `package.json`. Extending an
abstraction supplies the scripts. The table shows the default pipeline for a package build.

| Hook | Runs in | Inputs | Output | Does |
| --- | --- | --- | --- | --- |
| `jive:cicd:build:plan` | `context` (`Load Context`) | `JIVE_PIPELINE_CONTEXT` | `BuildPlan` JSON on stdout | Selects build targets, runners, task secrets, and repository secrets for assembly |
| `jive:cicd:build` | `build` (`Build & Audit (<id>)`) | `JIVE_BUILD_TARGET`, `JIVE_PIPELINE_CONTEXT` | `void` | Builds one target per matrix job, including `base` if the plan lists it |
| `jive:cicd:audit` | `build` (`Build & Audit (<id>)`) | `GITHUB_TOKEN`, `JIVE_BUILD_TARGET`, `JIVE_PIPELINE_CONTEXT` | `void` | Typechecks, lints, and tests the current target |
| `jive:cicd:deploy:plan` | `assemble` (`Assemble & Plan Deploy`) | `JIVE_PIPELINE_CONTEXT` | `UnifiedDeployPlan` JSON on stdout | Plans all deploy tasks, environments, URLs, runners, secrets, and ordering for the run |
| `jive:cicd:upload-artifacts` | `assemble` (`Assemble & Plan Deploy`) | `JIVE_PIPELINE_CONTEXT` | `void` | Prepares workspace files before Jive uploads `build-output` |
| `jive:cicd:deploy` | `deploy` (`<task.name>`) | `JIVE_DEPLOY_ENVIRONMENT`, `JIVE_PIPELINE_CONTEXT` | `void` | Deploys through `@jive-sh/jive` (cross-resource `setup` runs on organization deploy) |

## Pipeline jobs

A push, pull request or ordinary manual run goes through these five jobs
([reusable-pipeline.yml](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/.github/workflows/reusable-pipeline.yml#L44-L321)):

1. **`context` (`Load Context`):** Runs on `ubuntu-latest`, computes `JIVE_PIPELINE_CONTEXT`, and runs
   `jive:cicd:build:plan`.
2. **`build` (`Build & Audit (<id>)`):** Matrix job over `tasks` from `build:plan` (skipped cleanly when `tasks` is
   `[]`). Each matrix entry runs on `task.runsOn` with `JIVE_BUILD_TARGET=<task.id>`, sets up `task.requiredSecrets`,
   runs `jive:cicd:build` and `jive:cicd:audit`, and uploads `dist/` (when present) as `platform-output-<task.id>`.
3. **`assemble` (`Assemble & Plan Deploy`)** runs once on `ubuntu-latest` after every target passes audit. It
   installs dependencies, merges the `platform-output-*` artifacts into `dist/`, and loads `assembleRequiredSecrets`
   from the repository. It runs `jive:cicd:deploy:plan` and `jive:cicd:upload-artifacts` without rebuilding. If the
   plan schedules a deployment, the job uploads the workspace as `build-output`, including hidden files and excluding
   `node_modules`. It passes the base64-encoded plan to `read-deploy-plan`.
4. **`read-deploy-plan` (`Read Deploy Plan`):** Runs on `ubuntu-latest` without reading secrets (so GitHub Actions
   secret masks cannot drop JSON outputs) and decodes the deploy plan for `deploy`.
5. **`deploy` (`<task.name>`):** Matrix job over `tasks` from `deploy:plan` (skipped cleanly when `tasks` is `[]`).
   Each matrix entry runs on `task.runsOn` in GitHub environment `task.environment` with URL `task.url`, sets up
   `task.requiredSecrets`, and runs `jive:cicd:deploy`.

When [`prepare_workspace_in_deploy` is enabled](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/.github/workflows/reusable-pipeline.yml#L127-L182),
the workflow skips the build matrix and artifact transfer. Assembly still plans deployments. The
[deploy job](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/.github/workflows/reusable-pipeline.yml#L283-L305)
runs only for a push or manual run on `main`, and prepares, builds and audits the workspace before it deploys.

A manual run that names a dependency to prepare (the `package`, `version` or `expected_head` input) is different: it
runs only the separate
[`prepare-dependency` job](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/.github/workflows/reusable-pipeline.yml#L26-L42),
and none of the five jobs above.

## Inputs and stdout rules

Every hook runs as `bun run <script-name>` with no positional arguments:

- **`JIVE_PIPELINE_CONTEXT`:** JSON describing the run (`provider`, `repository`, `sourceBranch`, `sourceCommitSha`,
  and tagged `event`: `PULL_REQUEST`, `COMMIT`, or `DIRECT_WORKFLOW_RUN`), computed once in `context` and passed to all
  six hooks.
- **`JIVE_BUILD_TARGET`** identifies the matrix task for `jive:cicd:build` and `jive:cicd:audit`. To build a base
  package, include a task with `id: "base"` in the build plan. Assembly never creates a target.
- **`JIVE_DEPLOY_ENVIRONMENT`:** Bare string passed only to `jive:cicd:deploy`, set to the deploy task's `environment`.
  `jive:cicd:deploy:plan` does not receive `JIVE_DEPLOY_ENVIRONMENT` because it plans every deploy target in one call.
- **`GITHUB_TOKEN`:** The run's own token (`contents: read`), passed to `jive:cicd:audit`.

For the two stdout-parsed hooks (`jive:cicd:build:plan` and `jive:cicd:deploy:plan`), print only the documented JSON
object on stdout and send diagnostics to stderr.

## Plan JSON shapes

Both `jive:cicd:build:plan` and `jive:cicd:deploy:plan` select GitHub Actions runners with `RunsOn` and declare
per-task `requiredSecrets`:

```ts
type RunsOn =
  | string
  | [string, ...string[]]
  | { group?: string; labels?: string | [string, ...string[]] };

type BuildPlan = {
  tasks: Array<{
    id: string;
    runsOn: RunsOn;
    requiredSecrets?: string[];
  }>;
  ordering: "parallel" | "sequential";
  assembleRequiredSecrets?: string[];
};

type UnifiedDeployPlan = {
  tasks: Array<{
    name: string;
    environment: string;
    url: string;
    runsOn: RunsOn;
    requiredSecrets?: string[];
  }>;
  ordering: "parallel" | "sequential";
};
```

Returning `tasks: []` from `jive:cicd:build:plan` skips `build`, `assemble`, `read-deploy-plan`, and `deploy`, and the
workflow succeeds. Returning `tasks: []` from `jive:cicd:deploy:plan` skips uploading `build-output` and skips `deploy`,
and the workflow succeeds.

## Secrets

Each build or deploy task lists its own `requiredSecrets`. Assembly reads the build plan's top-level
`assembleRequiredSecrets` for `jive:cicd:deploy:plan` and `jive:cicd:upload-artifacts`. If both a build task and
assembly need the same secret, list it in both places. Omitted lists default to `[]`.

The pipeline exposes requested secrets as environment variables. Build and assembly use only repository secrets.
For a missing deploy secret such as `NPM_TOKEN`, the shared workflow can request an organization's connector
credential from Jive on `main` using GitHub Actions OIDC (`id-token: write`). See
[Credentials for pipelines](/resources/credentials/) and the
[CI/CD contract](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/CICD_API.md#L153-L200).

**Decided** (Alex, 2026-12-26): Repositories declare only the generic resources they deploy to or use in `package.json`
(no connector names, no account IDs, and no CI manifest `selectors`). Organizations (`jive-abstract-organization`) wire
each repository's resources to specific connectors/accounts (`<connector>.<id>`, falling back to the default connector
for that `<resource-provider>`) and run resource `setup` operations—such as wiring `package-registry.package` to
`git-host.repository` to create the package and register trusted publishing—when the **organization deploys**, rather
than during package CI. Package abstractions such as `jive-abstract-library` stay completely registry-independent and
speak only to `package-registry.package` through `@jive-sh/jive` ([Provisioning](/resources/provision/)).

**Current implementation:** deploy-time resource `setup` runs on organization deploy through
`connectors:runDeploySetup` (`jive-abstract-organization` `0.35.0+`), and both `jive provision`
(`@jive-sh/jive` `0.36.0`) and `app/connectors/npm-provision.ts` (`jive-abstract-organization` `0.63.0`) have been
removed. Legacy central-server npm credentials remain available through `jive user login --cicd` and
`connectorCredentials:issue` for repositories not yet migrated to organization-server trusted publishing
([Credentials for pipelines](/resources/credentials/#npm),
[Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).

## Step telemetry

Automatic CI step telemetry is [paused](https://github.com/jive-sh/jive-abstract-library/issues/27).
Use the GitHub Actions job log to check which steps ran, how long they took, and where a failure occurred.

The [standard hooks](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/common/command.ts#L99-L112)
currently run without automatic timing collection. The library's [job batching support](https://github.com/jive-sh/jive-abstract-library/pull/33)
groups the `cicd/ci.step.runs` counter and `cicd/ci.step.duration` histogram (milliseconds) into one batch per job.
The [shared pipeline](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/.github/workflows/reusable-pipeline.yml#L44-L321)
does not flush that batch. [Delivery after a failed job](https://github.com/jive-sh/jive-abstract-organization/issues/59#issuecomment-8289137572)
remains unverified.
