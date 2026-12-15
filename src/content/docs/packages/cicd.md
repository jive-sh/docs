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
| `jive:cicd:deploy` | deploy job, once per environment | Provisions the target when needed and deploys to it |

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

## CLI compatibility

Keep the CLI version and commands pinned by each deploy hook. Upgrading a developer's CLI doesn't
require any change to these jobs or their permissions. These examples show why the sign-in steps differ.

| Deploy hook | Pinned `@jive-sh/jive` | Commands |
| --- | --- | --- |
| [Convex](https://github.com/jive-sh/jive-abstract-organization/blob/c7801bd7fb107188b0bb54179224defb56716a52/src/deploy/deployment-provisioner.ts#L37-L72) | `0.15.1` | `jive login --cicd` then `jive provision convex-deployment <organization>` |
| [Earlier npm publishing hook](https://github.com/jive-sh/jive-abstract-library/blob/c70b5b0e1836f70b7c7ac90c957831d036f91ff4/src/internal/modules/jive-server/impl.ts#L6-L28) | `0.4.1` | `jive login --cicd` then `jive provision connector-package-registry <package>` with `--instance` |
| [npm publishing with direct job identity](https://github.com/jive-sh/jive-abstract-library/blob/f573ee5a3ecaed006be07d367b865d05d7d6069a/src/internal/modules/jive-server/impl.ts#L6-L29) | `0.26.0` | `jive provision connector-package-registry <package>` with `--instance`, using GitHub Actions OIDC directly |

[Provisioning](/resources/provision/) writes one JSON object to stdout. The hook must read it privately
and mask credentials before passing them on. Keep diagnostic output on stderr.
