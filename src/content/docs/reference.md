---
title: API reference
description: Every contract Jive's packages, CLI, daemon, extension and server agree on.
---

This reference covers every contract a package author, a pipeline, a person's machine or the Jive server relies on,
not only the server's functions.

| Part | Page |
| --- | --- |
| Package names: what a name means, and how the CLI finds packages by name | [Package names](/packages/names/) |
| What an abstract owns: its hooks, the config it asks of an extending package, the folders under `src`, the shared tsconfig | [Abstracts](/packages/abstracts/) |
| How a package runs in CI/CD | [CI/CD hooks](/packages/cicd/) |
| Connectors: the resource types a provider offers, and what a connector exposes | [Connectors](/resources/providers/) |
| Connecting an account: how a credential gets from an outside system to Jive | [Connecting an account](/resources/connect/) |
| Provisioning: making sure a resource exists | [Provisioning](/resources/provision/) |
| Sessions: the only three ways to get one | [Sessions](/server/sessions/) |
| The server's functions | [Server functions](/server/functions/) |
| Workflows: the BPMN diagram a workflow is drawn as, what runs it, and how work is designed as a graph of them | [Workflows](/workflows/) |
| The `jive` CLI, including [older installations and CI](/cli/#older-installations-and-ci) and [SSH outside Git](/cli/#ssh-and-file-signing-outside-git) | [CLI](/cli/) |

## Status labels

The [CLI v2 preview](/cli/) describes the new command layout. **Pending** means a command or behavior
still needs support from the CLI, daemon, organization or provider. Check the installed version's help
before changing scripts.

Other pages use these labels.

- **Built:** in code today, linked to the lines at a fixed commit.
- **Decided:** Alex decided it, quoted with the date; not built yet.
- **Proposed:** the default in effect until Alex changes it; not built yet.
