---
title: CI/CD hooks
description: How any package gets a pipeline from Jive without writing GitHub Actions YAML.
---

**Built.** Every Jive package defines six scripts in its `package.json`, and Jive's shared GitHub Actions pipeline
runs them. Nobody writes Actions YAML for a package; extending an abstraction supplies all six.

| Hook | Runs in | Inputs | Output | Does |
| --- | --- | --- | --- | --- |
| `jive:cicd:build:plan` | `context` (`Load Context`) | `JIVE_PIPELINE_CONTEXT` | `BuildPlan` JSON on stdout | Plans the build/audit matrix tasks, runners, secrets, and `assemble` runner |
| `jive:cicd:build` | `build` (`Build & Audit (<id>)`) and `assemble` (`Assemble & Plan Deploy`) | `JIVE_BUILD_TARGET`, `JIVE_PIPELINE_CONTEXT` | `void` | Builds each target (`<task.id>`), then assembles the final package (`base`) |
| `jive:cicd:audit` | `build` (`Build & Audit (<id>)`) | `GITHUB_TOKEN`, `JIVE_BUILD_TARGET`, `JIVE_PIPELINE_CONTEXT` | `void` | Typechecks, lints, and tests the current target |
| `jive:cicd:deploy:plan` | `assemble` (`Assemble & Plan Deploy`) | `JIVE_PIPELINE_CONTEXT` | `UnifiedDeployPlan` JSON on stdout | Plans all deploy tasks, environments, URLs, runners, secrets, and ordering for the run |
| `jive:cicd:upload-artifacts` | `assemble` (`Assemble & Plan Deploy`) | `JIVE_PIPELINE_CONTEXT` | `void` | Prepares workspace files before Jive uploads `build-output` |
| `jive:cicd:deploy` | `deploy` (`<task.name>`) | `JIVE_DEPLOY_ENVIRONMENT`, `JIVE_PIPELINE_CONTEXT` | `void` | Deploys through `@jive-sh/jive` (cross-resource `setup` runs on organization deploy) |

## Pipeline jobs

1. **`context` (`Load Context`):** Runs on `ubuntu-latest`, computes `JIVE_PIPELINE_CONTEXT`, and runs
   `jive:cicd:build:plan`.
2. **`build` (`Build & Audit (<id>)`):** Matrix job over `tasks` from `build:plan` (skipped cleanly when `tasks` is
   `[]`). Each matrix entry runs on `task.runsOn` with `JIVE_BUILD_TARGET=<task.id>`, sets up `task.requiredSecrets`,
   runs `jive:cicd:build` and `jive:cicd:audit`, and uploads `dist/` (when present) as `platform-output-<task.id>`.
3. **`assemble` (`Assemble & Plan Deploy`):** Runs once after the `build` matrix succeeds, on `assemble.runsOn`. Sets
   up `assemble.requiredSecrets`, installs dependencies, downloads all `platform-output-*` artifacts into `dist/`, runs
   `JIVE_BUILD_TARGET=base bun run jive:cicd:build`, runs unified `jive:cicd:deploy:plan`, runs
   `jive:cicd:upload-artifacts`, uploads `.` (excluding `node_modules`, including hidden files) as `build-output` when
   deployments are scheduled, and base64-encodes the deploy plan for `read-deploy-plan`.
4. **`read-deploy-plan` (`Read Deploy Plan`):** Runs on `ubuntu-latest` without reading secrets (so GitHub Actions
   secret masks cannot drop JSON outputs) and decodes the deploy plan for `deploy`.
5. **`deploy` (`<task.name>`):** Matrix job over `tasks` from `deploy:plan` (skipped cleanly when `tasks` is `[]`).
   Each matrix entry runs on `task.runsOn` in GitHub environment `task.environment` with URL `task.url`, sets up
   `task.requiredSecrets`, and runs `jive:cicd:deploy`.

## Inputs and stdout rules

Every hook runs as `bun run <script-name>` with no positional arguments:

- **`JIVE_PIPELINE_CONTEXT`:** JSON describing the run (`provider`, `repository`, `sourceBranch`, `sourceCommitSha`,
  and tagged `event`: `PULL_REQUEST`, `COMMIT`, or `DIRECT_WORKFLOW_RUN`), computed once in `context` and passed to all
  six hooks.
- **`JIVE_BUILD_TARGET`:** Bare string passed to `jive:cicd:build` and `jive:cicd:audit`: the task's `id` in each
  `build` matrix job, and `base` in `assemble`.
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
  assemble?: {
    runsOn: RunsOn;
    requiredSecrets?: string[];
  };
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

Each secret listed in a task's `requiredSecrets` (from `build:plan` for `build` and `assemble`, or from `deploy:plan`
for `deploy`) reaches that job's hooks as an environment variable. It comes from the repository's own secret when the
repository sets one. In the `deploy` job, any remaining secret is requested from Jive via GitHub Actions OIDC
(`id-token: write`), which hands over an organization's connector credential, such as `NPM_TOKEN`, only to the shared
pipeline's `deploy` job on `main` ([Credentials for pipelines](/resources/credentials/)). The `build` and `assemble`
jobs never ask Jive for secrets. So a package of an organization registered with Jive publishes to npm with no secret of
its own.

The full contract is
[CICD_API.md](https://github.com/jive-sh/jive/blob/80babab83fe1ef013ebd2391dde69a7e9a268de9/CICD_API.md) in the
jive repository; this page summarizes it.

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

**Built** ([`ci-telemetry.ts`](https://github.com/jive-sh/jive-abstract-library/blob/b885bc96a77e909a0a5107af6098de90ea540889/src/internal/public/ci-telemetry.ts),
[`ci-step-timing.ts`](https://github.com/jive-sh/jive-abstract-library/blob/b885bc96a77e909a0a5107af6098de90ea540889/src/internal/public/ci-step-timing.ts),
and [`command.ts`](https://github.com/jive-sh/jive-abstract-library/blob/b885bc96a77e909a0a5107af6098de90ea540889/src/internal/common/command.ts)
in `jive-abstract-library` `0.35.0`; [`app/connectors/on.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/6a20a2a2db989da7458a3e69192996cfc33958b3/app/connectors/on.ts)
in `jive-abstract-organization` `0.96.0`).

Jive's shared workflow ([`reusable-pipeline.yml`](https://github.com/jive-sh/jive/blob/90ace3df1c027a564f3660b27e8874692d63ff11/.github/workflows/reusable-pipeline.yml))
contains **zero telemetry steps, zero vendor endpoints, and zero extra secrets**. Instead, CI/CD step metrics are emitted
by package abstractions themselves through `jive-abstract-library`'s `makeCicdCommandFactory` / `withCiCommandTelemetry`
and sub-step timing helpers (`withCiStepTiming` and `recordCiStepTiming`).

When a hook runs in CI (`CI=true`/`1` or `GITHUB_ACTIONS=true`, unless opted out with `JIVE_CI_TELEMETRY_DISABLED=1`):

1. The outermost abstraction hook sets `JIVE_CI_TELEMETRY_ACTIVE=1` (preventing double-emission when an abstraction
   delegates to `runLibraryHook`) and creates a hook-scoped NDJSON timing file at `JIVE_CI_STEP_TIMINGS_FILE`.
2. Individual sub-steps append timings to that file—for example `build:compile`, `build:install-local`,
   `audit:manifest`, `audit:tsc`, `audit:test`, `audit:renovate`, `audit:platform-artifact`, and custom abstraction lint
   or audit phases.
3. On exit, the hook builds one low-cardinality batch under namespace `cicd` and pipes it to the vendor-agnostic CLI
   command:

   ```sh
   jive org <org> on observability.metric ingestBatch --id cicd --input -
   ```

The command authenticates solely with the job's GitHub Actions OIDC token (`id-token: write`) and requires zero GitHub
Actions secrets. On the organization server, verified CI jobs (`job` or `ci-job`) calling
`observability.metric ingestBatch` on `cicd` through a repository binding or the organization's `observability` default
(never an explicit `--connector` override) receive a single-call ephemeral grant scoped strictly to `metric` `cicd`
`ingest`. Emission is strictly fail-open (15-second timeout, with JWT/bearer-redacted diagnostics written to stderr so
stdout-parsed hooks such as `jive:cicd:build:plan` and `jive:cicd:deploy:plan` stay pure).

| Metric | Kind | Unit | Measures |
| --- | --- | --- | --- |
| `cicd/ci.step.runs` | Counter | `1` | Count of executed CI commands and sub-steps (`value: 1` per execution) |
| `cicd/ci.step.duration` | Histogram | `ms` | Wall-clock duration of each CI command and sub-step |

Every sample carries low-cardinality attributes: `repository`, `abstraction`, `job` (`context`, `build`, `deploy`, or
`other`), `step`, `outcome` (`success`, `failure`, or `cancelled`), `event` (`push`, `pull_request`,
`workflow_dispatch`, or `other`), `ref_category` (`default_branch`, `branch`, `pull_request`, `tag`, or `other`), and
`environment` on deploy hooks. See [Observability (Maple)](/resources/providers/#observability-maple) and
[Observability and telemetry](/organizations/#observability-and-telemetry) for querying these metrics and reconciling
CI/CD dashboards.
