---
title: API reference
description: Find the contracts for Jive organizations, packages, pipelines, connectors, sessions, workflows and the CLI.
---

Use this index to find the contracts Jive uses to build and deploy packages, connect external services,
authorize users and run workflows.

| Part | Page |
| --- | --- |
| How teams and permissions control access to resources | [Organizations & Teams](/organizations/) |
| Package names: what a name means, and how the CLI finds packages by name | [Package names](/packages/names/) |
| How to list public Jive packages by kind | [Package index API](/packages/index-api/) |
| What an abstraction owns: its hooks, the config it asks of an extending package, the folders under `src`, the shared tsconfig | [Abstractions](/packages/abstracts/) |
| How a package runs in CI/CD | [CI/CD hooks](/packages/cicd/) |
| Connectors: the resource types a provider offers, and what a connector exposes | [Connectors](/resources/providers/) |
| Connecting an account: how a credential gets from an outside system to Jive | [Connecting an account](/resources/connect/) |
| How notifications from external services become resource events | [Webhooks](/resources/webhooks/) |
| Provisioning: making sure a resource exists | [Provisioning](/resources/provision/) |
| How a deploy job obtains credentials without storing secrets in the repository | [Credentials for pipelines](/resources/credentials/) |
| Sessions: the only three ways to get one | [Sessions](/server/sessions/) |
| The server's functions | [Server functions](/server/functions/) |
| Workflows: the BPMN diagram a workflow is drawn as, what runs it, and how work is designed as a graph of them | [Workflows](/workflows/) |
| The `jive` CLI | [CLI](/cli/) |

## Status labels

Every contract on these pages carries one of these labels:

- **Built:** in code today, linked to the lines at a fixed commit.
- **Decided:** Alex decided it, quoted with the date; not built yet.
- **Proposed:** the default in effect until Alex changes it; not built yet.
- **Direction:** where Alex has said Jive is going, quoted with the date, with no design decided yet
  ([Workflows](/workflows/) uses it most).

Code that is merged but not yet in a published release is marked **merged, not released** and names the newest
published version, so you can tell whether the package you install has it.
