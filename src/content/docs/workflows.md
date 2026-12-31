---
title: Workflows
description: What a workflow on Jive is, how it is drawn as a BPMN diagram, and how work on Jive is designed as a graph of workflows.
---

An agentic workflow on Jive is a durable process: tasks move through steps, and each step is code, an agent call or
another workflow. Designing that work (the workflows, their steps, and how tasks flow between them) is **graph
engineering**. This page says what a workflow is, how one is drawn and built, what its views show, and where Jive's
workflows are going.

Each part is marked **Built** (in code today, linked), **Decided** (Alex decided it; where it is code still to be
built, the part says "not built") or **Direction** (where Alex has said Jive is going, with no design decided).

## One concept at every depth

**Decided** (Alex, 2026-11-19: "workflows all the way down"; 2026-11-27: "a workflow is a workflow. there's no "type"
of workflow"). **Built** in `@jive-sh/workflow-platform` 1.0.0
([README](https://unpkg.com/@jive-sh/workflow-platform@1.4.9/README.md)). A workflow is steps, and a step is code, an
agent or another workflow. The outermost workflow is an ordinary workflow too:

- There is no separate grouping beside steps. A group of steps is a step that is itself a workflow (Alex, 2026-11-21:
  "there should be no separate concept of a phase or level").
- Every workflow has the same parts: a task schema, a queue on every line, budgets, end states and records. There is
  no type of workflow to branch on.
- Before a concept is added to the platform, the need is expressed with workflows and steps.

## Graph engineering

**Decided,** as rules for designing work. A project built on Jive is evidence that an organization made only of workflows can carry real work. Doing its
work by hand hides the gaps the project exists to show. So:

- **A gap is fixed in the step that produced the wrong data,** traced before any fix is proposed. Never a corrective
  step downstream, and never a special case per instance (Alex, 2026-11-22: "jive graph engineering skill should
  stipulate real fixes rather than hardcoding a fix for every case"). A gap no step owns is fixed in the platform, so
  every later project gets it.
- **A workflow owns its tasks' state.** A task is done when its own workflow decides so; no other workflow checks or
  completes another's work.
- **What the work needs is produced by a step.** A name, a record or a mapping is recorded by the step whose job it is,
  and tasks waiting on it are retried by the workflow when it lands.
- **A run starts only when it can make progress.** Work that can't move now waits without a run cycling on it.

## A workflow is a BPMN diagram

**Built.** A workflow package writes its steps as code and draws each workflow as a BPMN 2.0 diagram
([jive-abstract-agentic-workflow](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/6f89702b56ac42ff5b2ea6091fc04621252aa484/README.md#L37-L62),
0.1.0 on npm; its README calls it a working draft). Alex, 2026-11-27: "events are supposed to be the start of workflows
as in circles just like in bpmn". The diagram is the workflow's contract: every element binds to the package's code by an explicit `jive:`
attribute, never by its label, so renaming a step's box changes nothing it does. Abridged from the abstract's
[sample](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/6f89702b56ac42ff5b2ea6091fc04621252aa484/src/template/workflows/sample-workflow.bpmn):

```xml
<bpmn:startEvent id="taskArrives" name="a task arrives" jive:kind="task" jive:schema="sampleTask" />
<bpmn:serviceTask id="greet" name="Greet" jive:kind="code" jive:export="greet" />
<bpmn:endEvent id="endGreeted" name="greeted" jive:end="greeted" />
```

| In the workflow | In the diagram |
| --- | --- |
| A task arrives, a field changes, a timer ticks, a request, an item joins a declared list | A start event (a circle), `jive:kind` `task`, `change`, `timer`, `request` or `list` |
| A code step, an agent step, a sub-workflow | A service task, a task or a call activity, `jive:kind` `code`, `agent` or `workflow` |
| A decision on a step's end states | An exclusive gateway, one line out per end state |
| An end state | An end event |

The full contract, with every attribute, is in
[the abstract's README](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/6f89702b56ac42ff5b2ea6091fc04621252aa484/README.md#L37-L81).

**Built: the compiler.** `jive-agentic-workflow compile` checks each diagram against what the package exports (a missing
export, a step drawn as the wrong element, an end state with nowhere to go) and reports every problem with its file and
line. It then writes the workflow as a call of `@jive-sh/workflow-platform`'s `Workflow.make`. A workflow package's
deploy only publishes it as a library (Alex, 2026-11-28: "the deploy of a workflow just publishes a library").

## What a workflow runs in

**Current implementation vs target:**

- **Decided (Alex, 2026-12-26) target:** `jive-abstract-organization` owns only generic wiring between installed
  connectors, workflows, and repositories—wiring declared resources to `<connector>.<id>` (falling back to the
  organization's default connector for `<resource-provider>`) and running resource `setup` operations at organization
  deploy time ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).
- **Built today (legacy deviations being removed):** two layers
  ([README](https://github.com/jive-sh/jive-abstract-organization/blob/849f1210cc678a6a39ec7440db1b00fc2abcf946/README.md#what-it-provides)):
  a workflow's engine is a Convex component (`@jive-sh/workflow-platform`), and `jive-abstract-organization` currently
  bundles workflow execution runtime, workflow comments, compute launching, and worker-access modules (`app/workflows`,
  `app/comments`, `app/compute`, `app/worker-access`) inside the organization Convex app. Those workflow runtime,
  comment, compute, and worker-access modules are legacy deviations being removed from `jive-abstract-organization`.
  Organizations declare their installed workflows in `src/index.ts` (for example in
  [jive-sh/organization](https://github.com/jive-sh/organization/blob/main/src/index.ts)), and
  `jive-organization cicd build` compiles the Convex component mounts and function wrappers into `dist/convex/`.

## Seeing a workflow

**Built** (`@jive-sh/workflow-platform` 1.2.0,
[dashboard README](https://unpkg.com/@jive-sh/workflow-platform@1.4.9/dashboard/README.md)). `mountWorkflowView` draws
one workflow's diagram in a page, laid out top to bottom like an activity diagram, with:

- the tasks at every step and line, or the time, tokens or cost, picked in a dropdown;
- a pie splitting that metric across the steps;
- a panel for the step or line clicked: its tasks, stats, latest runs and transcripts.

**Built as display only:** the view reads a workflow and can't change one. A diagram is edited in a BPMN editor such as
bpmn-js, outside Jive.

## Workflow step telemetry

**Built** ([`src/workflows/telemetry.ts`](https://github.com/jive-sh/workflow-platform/blob/e02d48f42ee19bb1a85d9fb38c4e33bf20353447/src/workflows/telemetry.ts)
in `@jive-sh/workflow-platform` `6.12.0`; [`app/workflows/telemetry.ts`](https://github.com/jive-sh/jive-abstract-organization/blob/6a20a2a2db989da7458a3e69192996cfc33958b3/app/workflows/telemetry.ts)
in `jive-abstract-organization` `0.96.0`).

After workflow step lifecycle transitions commit, `@jive-sh/workflow-platform` constructs low-cardinality metric batches
in namespace `workflows` (`buildStepTelemetryMetrics`), and the organization's emitter
(`createObservabilityStepTelemetryEmitter`) forwards them asynchronously to the organization's connected
`observability.metric` connector (`ingestBatch`) under a single-call ephemeral grant (`organization:workflow-telemetry`).
Target connection selection follows the same precedence as `connectors:on`: explicit workflow binding, unique workflow
resource binding, organization `observability` default, or the first active connector implementing
`observability.metric` `ingestBatch`. Emission is vendor-agnostic and strictly fail-open so missing connectors,
disconnected accounts, or observability outages never block or fail workflow steps.

| Metric | Kind | Unit | Measures |
| --- | --- | --- | --- |
| `workflows/workflow.step.wait_duration` | Histogram | `ms` | Time a step spent waiting in queue, waiting to retry, or waiting for external input (`wait_kind`: `queue`, `retry`, or `input`) |
| `workflows/workflow.step.waits` | Counter | `1` | Count of step wait transitions (`outcome`: `started`, `resumed`, or `withdrawn`) |
| `workflows/workflow.step.duration` | Histogram | `ms` | Active step execution duration (`attempt_kind`: `initial` or `retry`) |
| `workflows/workflow.step.runs` | Counter | `1` | Count of finished step executions (`outcome`: `completed`, `failed`, `outside_failed`, `lease_expired`, or `withdrawn`) |

All workflow step metrics carry bounded, low-cardinality attributes: `organization`, `workflow`, `step_id`, `step_kind`,
and `outcome`, plus `wait_kind` and optional `input_event` on wait metrics, `attempt_kind` and optional `end_state` on
execution metrics, and optional `worker_kind` (`compute` or `managed`), `device`, and `model`. Ephemeral compute worker
IDs (`compute:<pool>/<id>`) collapse to `device: "compute"` to prevent unbounded cardinality. See
[Observability (Maple)](/resources/providers/#observability-maple) and
[Observability and telemetry](/organizations/#observability-and-telemetry).

## Editing a workflow

**Direction** (Alex, 2026-11-27; not built). Workflows get a UI that resembles BPMN diagrams, is edited the way a design
is in Figma, and takes comments that can tag agents.

**Decided** (2026-11-28; not built): the diagram is written by a customized bpmn-js editor. Nothing of it ships today:
the view above only reads a workflow, and no editor is published.

## Jive as a provider

**Direction** (Alex, 2026-11-21; not built): "long term jive will actually function as a provider, so instead of
selecting opus for example i select jive". Where a person today picks a model to do work, they would pick Jive, and
Jive would do the work as durable workflows.
