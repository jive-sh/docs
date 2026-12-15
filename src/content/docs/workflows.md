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

**Built as libraries.** Two layers
([README](https://github.com/jive-sh/jive-abstract-organization/blob/4e7d5b70413aca8421b23eabf699884b416826ff/README.md#what-it-provides)):
a workflow's engine is a Convex component (`@jive-sh/workflow-platform`), and an organization is the Convex app that
installs one component for each workflow it runs, binds the resources they declare to its own connections, gives their
steps to its workers and supplies the implementations its workflows use, such as saving files and running agents.
Nothing hands a task from one workflow to another, so a task that reaches a sub-workflow step fails there. Jive's
own organization installs no workflow yet
([installed.ts](https://github.com/jive-sh/jive-sh-organization/blob/c3c840f5d32b8e878a51fca036b40d32b2dfe8f5/src/convex/installed.ts)).

## Seeing a workflow

In the [CLI v2 preview](/cli/#inspect-an-organization), members of a managed organization with workflow
queries can run `jive org acme workflow list`, then `jive org acme workflow release task list` to find a task
in `release`. The preview disables [task creation and manual moves](/cli/#create-and-move-tasks).
Who may create or move tasks is still undecided.

**Decided.** A manual move names the next step without replaying an event. If the step has several
incoming queues, the workflow uses a dedicated manual-entry queue for that step. If the task is running,
the CLI names the running step and refuses the move. The task stays in place and no move is scheduled.

**Built** (`@jive-sh/workflow-platform` 1.2.0,
[dashboard README](https://unpkg.com/@jive-sh/workflow-platform@1.4.9/dashboard/README.md)). `mountWorkflowView` draws
one workflow's diagram in a page, laid out top to bottom like an activity diagram, with:

- the tasks at every step and line, or the time, tokens or cost, picked in a dropdown;
- a pie splitting that metric across the steps;
- a panel for the step or line clicked: its tasks, stats, latest runs and transcripts.

**Built as display only:** the view reads a workflow and can't change one. A diagram is edited in a BPMN editor such as
bpmn-js, outside Jive.

## Editing a workflow

**Direction** (Alex, 2026-11-27; not built). Workflows get a UI that resembles BPMN diagrams, is edited the way a design
is in Figma, and takes comments that can tag agents.

**Decided** (2026-11-28; not built): the diagram is written by a customized bpmn-js editor. Nothing of it ships today:
the view above only reads a workflow, and no editor is published.

## Jive as a provider

**Direction** (Alex, 2026-11-21; not built): "long term jive will actually function as a provider, so instead of
selecting opus for example i select jive". Where a person today picks a model to do work, they would pick Jive, and
Jive would do the work as durable workflows.
