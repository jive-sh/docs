---
title: Workflows
description: What a workflow on Jive is, its step kinds, how it is drawn as a BPMN diagram, where its steps run, how people review and comment on it, and how work on Jive is designed as a graph of workflows.
---

An agentic workflow on Jive is a durable process: tasks move through steps, and each step is code, a classifier's
decision, an agent call, a wait for a person, or another workflow. Designing that work (the workflows, their steps, and
how tasks flow between them) is **graph engineering**. This page says what a workflow is, how one is drawn and built,
where its steps run, how people see, review and comment on it, and where Jive's workflows are going.

Each part is marked **Built** (in code today, linked), **Decided** (Alex decided it; where it is code still to be
built, the part says "not built") or **Direction** (where Alex has said Jive is going, with no design decided).

## One concept at every depth

**Decided** (Alex, 2026-11-19: "workflows all the way down"; 2026-11-27: "a workflow is a workflow. there's no "type"
of workflow"). **Built** in `@jive-sh/workflow-platform` since 1.0.0.
This page's examples and links describe [7.1.0](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/README.md#L1-L6).
Newer majors are published: [8.14.1](https://github.com/jive-sh/workflow-platform/actions/runs/53265429694), the latest,
shipped on 2027-01-02
([jive-sh/workflow-platform#118](https://github.com/jive-sh/workflow-platform/pull/118),
[`c9cacaa`](https://github.com/jive-sh/workflow-platform/commit/c9cacaa34669ac099af7bbe6e101d2b98834eae8)). The [workflow compiler](https://www.npmjs.com/package/jive-abstract-agentic-workflow/v/0.16.1) still declares
`@jive-sh/workflow-platform` `^5.0.0` as its peer, and which versions it will support is
[not decided](https://github.com/jive-sh/jive-abstract-agentic-workflow/issues/10). Check that issue before upgrading.

A workflow is steps, and a step is code, an agent or another workflow. The outermost workflow is an ordinary workflow
too:

- There is no separate grouping beside steps. A group of steps is a step that is itself a workflow (Alex, 2026-11-21:
  "there should be no separate concept of a phase or level").
- Every workflow has the same parts: a task schema, a queue on every line, budgets, end states and records. There is
  no type of workflow to branch on.
- Before a concept is added to the platform, the need is expressed with workflows and steps.

## Step kinds

**Built** in `@jive-sh/workflow-platform`
([step builders](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/src/definition/workflow.ts#L200-L221),
[activities](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/src/definition/workflow.ts#L160-L174)).
A worker runs code and agent steps. An agent step takes one unit of its workflow's agent budget, and a code step takes
one unit of its CPU budget
([step.ts](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/src/definition/step.ts#L86-L90)).
A sub-workflow step runs inside Convex and takes neither. Two kinds of code step say who really does the work: a
classifier, or a person.

| Step | Declared with | Does the work | What it costs |
| --- | --- | --- | --- |
| Code | `step.code` | The step's own code: fetch, check, match, post | CPU budget, no tokens |
| Decision | `step.decision`, with a `decision` model group and an `activity` holding its question | The step's code asks a small classifier from its model group (such as Jev), and returns one of the step's end states | CPU budget, the classifier's call |
| Agent | `step.agent`, with an `agent` model group | A model, under a turn limit and the scopes the step declares | Agent budget and its tokens |
| Human | `step.code` with `activity.kind: "human"` | A person. The diagram shows the step as theirs, and the task waits at an end state until a change event carrying their input resumes it | CPU budget, no tokens |
| Sub-workflow | A step that is another workflow | That workflow's own steps | Its own budgets |

A model group lists the workflow resources and exact model IDs a decision or agent step may use, in order of
preference. The organization binds each resource to a connector account and picks the first choice that is available
([Agent models and Decision models](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/README.md#L1214-L1257)):

```ts
import type { ModelGroups } from "@jive-sh/workflow-platform"

const generation = { provider: "agentic", type: "generative-inference", permissions: ["generate"] } as const
const resources = {
  primary: generation,
  backup: generation,
  evaluator: { provider: "classifier", type: "classifier", permissions: ["classify"] },
} as const

const modelGroups = {
  writing: {
    kind: "agent",
    title: "Drafting",
    choices: [
      { resource: "primary", model: "claude-opus-4-6" },
      { resource: "backup", model: "claude-opus-4-6" },
    ],
  },
  checking: { kind: "decision", choices: [{ resource: "evaluator", model: "jev" }] },
} as const satisfies ModelGroups<typeof resources>
```

The landing page's workflow examples use all four runnable kinds. In PR Reviewer, `classifyRisk` is a decision step
that sends routine changes to a code step that approves them and high-risk changes to an agent review. In Dependency
Rollouts, `maintainerReview` is a human step that waits for the package owner.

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

**Built.** A workflow package writes its steps as Effect code and draws each workflow as a BPMN 2.0 diagram
([jive-abstract-agentic-workflow](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/999f1e574009115acbf85bbc9a50c2044d36bb4a/README.md#L1-L15),
0.16.1). Alex, 2026-11-27: "events are supposed to be the start of workflows as in circles just like in bpmn". The
diagram is the workflow's contract: every element binds to the package's code by an explicit `jive:` attribute, never by
its label, so renaming a step's box changes nothing it does. Abridged from the abstraction's
[sample](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/999f1e574009115acbf85bbc9a50c2044d36bb4a/src/template/workflows/sample-workflow.bpmn):

```xml
<bpmn:startEvent id="taskArrives" name="Greeting requested" jive:kind="task" jive:schema="sampleTask" />
<bpmn:serviceTask id="greet" name="Greet" jive:kind="code" jive:export="greet" />
<bpmn:endEvent id="endGreeted" name="greeted" jive:end="greeted" />
```

| In the workflow | In the diagram |
| --- | --- |
| A task arrives, a field changes, a timer ticks, a request, an item joins a declared list | A start event (a circle), `jive:kind` `task`, `change`, `timer`, `request` or `list` |
| A code step, a decision step or a human step | A service task, `jive:kind="code"`: the step's export (`step.code` or `step.decision`) says which |
| An agent step | A task, `jive:kind="agent"` |
| A sub-workflow, or one sub-workflow task per entry of a list field | A call activity, `jive:kind="workflow"` (with `jive:each` for one task per entry) |
| A decision on a step's end states | An exclusive gateway, `jive:ends` naming the step, one line out per end state |
| A loop capped at a number of trips | A line out of an end state with `jive:limit` and `jive:giveUp` |
| An end state | An end event, `jive:end` |

A decision step is drawn like any code step. In the abstraction's
[Answer a comment fixture](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/999f1e574009115acbf85bbc9a50c2044d36bb4a/src/fixtures/limited-loop/src/index.ts#L21-L35),
`checkReply` is a `step.decision` drawn as
`<bpmn:serviceTask id="checkReply" name="Check reply" jive:kind="code" jive:export="checkReply">`. Its gateway
routes `again` back to the drafting step at most twice. The full contract, with every attribute, is in
[the abstraction's README](https://github.com/jive-sh/jive-abstract-agentic-workflow/blob/999f1e574009115acbf85bbc9a50c2044d36bb4a/README.md#L139-L163).

**Built: the compiler.** `jive-agentic-workflow compile` checks each diagram against what the package exports (a missing
export, a step drawn as the wrong element, an end state with nowhere to go) and reports every problem with its file and
line. It then writes the workflow as a call of `@jive-sh/workflow-platform`'s `Workflow.make`. A workflow package's
deploy only publishes it as a library (Alex, 2026-11-28: "the deploy of a workflow just publishes a library").

## Jive's published workflows

**Built.** Jive's own workflows are public packages built with `jive-abstract-agentic-workflow`. The `jive-sh`
organization installs all five
([src/index.ts](https://github.com/jive-sh/organization/blob/50e4657c4066cd694b55ee2df76c05cc4a02687e/src/index.ts#L21-L27)):

| Package | What it does |
| --- | --- |
| [`jive-agentic-workflow-comment-answering`](https://github.com/jive-sh/jive-agentic-workflow-comment-answering) | A comment left on a workflow diagram element becomes a task. The agent answers it or posts a plan, and an approved plan is carried out |
| [`jive-agentic-workflow-skill-refinement`](https://github.com/jive-sh/jive-agentic-workflow-skill-refinement) | One feedback item becomes a tested change to the synced skills |
| [`jive-agentic-workflow-dependency-updates`](https://github.com/jive-sh/jive-agentic-workflow-dependency-updates) | Checks Renovate pull requests against invariants, runs CI, migrates consumers within a retry budget, merges under repository policy, verifies releases and tracks adoption downstream |
| [`jive-agentic-workflow-compute-check`](https://github.com/jive-sh/jive-agentic-workflow-compute-check) | Proves an organization's compute path by running a step on a machine its launcher starts |
| [`jive-agentic-workflow-command-doc-maintenance`](https://github.com/jive-sh/jive-agentic-workflow-command-doc-maintenance) | Keeps the Contents list of a project tab in a shared document up to date |

## What a workflow runs in

**Current implementation vs target:**

- **Decided (Alex, 2026-12-26) target:** `jive-abstract-organization` owns only generic wiring between installed
  connectors, workflows, and repositories—wiring declared resources to `<connector>.<id>` (falling back to the
  organization's default connector for `<resource-provider>`) and running resource `setup` operations at organization
  deploy time ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).
- **Built today (legacy deviations being removed):** two layers
  ([README](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#L181-L230)):
  a workflow's engine is a Convex component (`@jive-sh/workflow-platform`), installed once per workflow, and
  `jive-abstract-organization` currently bundles workflow execution runtime, workflow comments and compute launching
  (`app/workflows`, `app/comments`, `app/compute`) inside the organization Convex app. Those modules are legacy
  deviations being removed from `jive-abstract-organization`. Organizations declare their installed workflows in
  `src/index.ts` (for example in
  [jive-sh/organization](https://github.com/jive-sh/organization/blob/50e4657c4066cd694b55ee2df76c05cc4a02687e/src/index.ts)),
  and `jive-organization cicd build` compiles the Convex component mounts and function wrappers into `dist/convex/`.
  Every call a workflow's run makes to a connector is authorized in organization code
  ([Authorization in organization code](/organizations/#authorization-in-organization-code)).

## Where steps run

**Built.** Workers take tasks from the organization's Convex server and run the code and agent steps, and
sub-workflow steps run inside Convex
([README](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/README.md#L1-L6)).
A worker is one of two kinds:

- **A machine you run yourself**, such as a laptop serving workflows through skill-sync, runs the platform's worker loop
  (`workOnce`, `workUntilIdle` or `workForever`). Since 6.9.0 it subscribes to the `waiting` query for the steps it
  serves instead of asking for work on a timer.
- **A compute worker** (2.3.0) is a machine the platform starts for a step that declares one (`maybeMachine`: its
  image, module, and how many may run at once), on a `compute.worker` resource the organization binds to a pool on its
  compute connector, such as `jive-connector-digitalocean`. The platform's launcher starts machines for waiting tasks
  within the workflow's budgets and removes idle ones once their runs finish, unless the workflow keeps them warm
  (`keepWarm`, 6.2.0). Since 7.0, the platform, not the connector, checks which machines the launcher may start, read
  and remove
  ([Steps on compute workers](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/README.md#L528-L534),
  [Upgrading to 7.0](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/README.md#L35-L52)).
  `jive-agentic-workflow-compute-check` proves that path end to end for an organization.

**Decided** (2027-01-02, recorded in
[jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)). Alex retired the workpool
resource provider
([`jive-resource-provider-workpool`](https://github.com/jive-sh/jive-resource-provider-workpool/tree/8b42bb29d3245f1e5e3e752cd79e1d27f277a414))
and its Convex connector
([`jive-connector-workpool-convex`](https://github.com/jive-sh/jive-connector-workpool-convex/tree/4296f4b7606ab1762fa53bd61e35505ef29141a6)).
No organization had installed either. Coordinating a mixed fleet of laptops and cloud machines becomes part of the
organization's own workflow runtime, `@jive-sh/workflow-platform` with `jive-abstract-organization`. It will be the only
queue of tasks, and it will assign each task to an eligible online machine. Each machine will register itself, renew
its registration with a slow heartbeat, and watch a live query of the tasks assigned to it. If a machine doesn't claim
a task in time, the task goes to another machine.

**Built** in 8.12.0, the first part of jive-sh/workflow-platform#42
([jive-sh/workflow-platform#114](https://github.com/jive-sh/workflow-platform/pull/114),
[README](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/README.md#L1754-L1784)):

- **A worker pool** in the platform's Convex component
  ([`component/workerPool.ts`](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/component/workerPool.ts)).
  A machine joins a runner group with `register`, renews itself with a `heartbeat` that writes only its own row, stops
  taking new tasks with `drain`, and leaves with `unregister`. It watches the tasks assigned to it through the
  `assignedTasks` live query
  ([`assignedTasks`](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/component/workerPool.ts#L732-L736)).
  By default a machine heartbeats every 60 seconds and is marked offline 180 seconds after its last one, and a machine
  holding a task's affinity key warm goes first unless the task has waited 60 seconds
  ([defaults](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/src/worker-pool/validators.ts#L4-L23)).
  A task a machine doesn't claim within 20 seconds goes to the next eligible machine
  ([`expireClaim`](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/component/workerPool.ts#L977-L992)).
- **`workerPoolFunctions`**, the functions an organization gives its machines to reach the pool. It takes each
  machine's identity from its organization session or its launch-bound session, never from the call's arguments
  ([`src/worker-pool/functions.ts`](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/src/worker-pool/functions.ts#L61-L70)).
- **Runner groups**
  ([`src/runner-groups.ts`](https://github.com/jive-sh/workflow-platform/blob/58588d5271dcbe073270754a2eb4df89cb0471e5/src/runner-groups.ts#L136-L249)).
  `defineRunnerGroup` declares a group of machines on a compute connector, pinned to a literal container image.
  `bindRunnerGroup` and `bindWorkflowRunnerGroups` bind groups to a workflow's steps, and binding a group whose image
  differs from its step's fails to type-check. The file imports nothing, so type-checking an organization's
  `src/index.ts` never pulls in step code.

**Built** in 8.13.0, the second part of jive-sh/workflow-platform#42
([jive-sh/workflow-platform#115](https://github.com/jive-sh/workflow-platform/pull/115),
[README](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/README.md#L1777-L1797)):

- **Step images keep their literal type.** `Workflow.machine` (and `machineSpec`) keep a step's container image as a
  literal type instead of widening it to `string`
  ([`Workflow.machine`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/src/definition/workflow.ts#L585-L589),
  [`MachineSpec`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/src/compute/machine.ts#L46-L57)).
  `Workflow.make` records the image of each step that declares a machine, and `Workflow.stepImagesOf(workflow)`
  (also exported as `workflowStepImagesOf`) reads that map back
  ([`stepImagesOf`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/src/definition/workflow.ts#L806-L821)).
  Passed to `bindWorkflowRunnerGroups`, it makes binding a runner group whose image differs from the workflow's own step
  fail to type-check, and fail when it runs
  ([`bindWorkflowRunnerGroups`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/src/runner-groups.ts#L231-L262)).
- **A worker loop for the pool.** `organizationWorkerPoolClient` reaches `workerPoolFunctions` with the machine's
  existing organization or launch-bound session, and watches `assignedTasks` through a Convex live subscription
  instead of asking on a timer
  ([`subscribeAssignedTasks`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/worker/pool-client.ts#L266-L293)).
  `runPoolWorker` registers with its runner group, heartbeats every 60 seconds by default and sends its warm keys only
  when they change, claims each task as it is assigned, runs up to `maxConcurrency` at once and reports
  `completeTask` or `failTask`
  ([`runPoolWorker`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/worker/pool-worker.ts#L118-L362)).
  When told to stop, it drains, waits for its running tasks to finish and unregisters
  ([shutdown](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/worker/pool-worker.ts#L364-L380)).
  `workInPool` runs a workflow's steps this way
  ([`workInPool`](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/worker/pool-worker.ts#L405-L458)),
  and a compute machine runs it when `JIVE_WORKER_POOL_MODULE` and `JIVE_RUNNER_GROUP` are set, stopping on `SIGTERM`
  or `SIGINT`
  ([compute worker](https://github.com/jive-sh/workflow-platform/blob/24ca0bc15db179683369c2f8a9b0f3857a1755ba/worker/compute-worker.ts#L490-L519)).
  The worker loop that takes tasks with `take` is unchanged.

**Built** in 8.14.0, the third part of jive-sh/workflow-platform#42
([jive-sh/workflow-platform#117](https://github.com/jive-sh/workflow-platform/pull/117),
[README](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/README.md#L1779-L1790)):

- **The engine sends its tasks to the pool, when the organization turns it on.** The organization passes
  `workflowFunctions` a `maybeWorkerPoolEnqueue` reference to `workerPool:enqueueTask` and its `runnerGroupBindings`
  (from `bindWorkflowRunnerGroups` or `bindRunnerGroup`), and exports the new `admitPoolWork`
  ([`admitPoolWork`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/src/workflows/functions.ts#L717-L733)).
  `WORKFLOW_FUNCTIONS_DEFAULTS` sets neither, which leaves `take` as the only way a task reaches a worker
  ([defaults](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/src/workflows/functions.ts#L118-L126)),
  and `register` hands the hook only to workflows with a bound step
  ([`register`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/src/workflows/functions.ts#L277-L301)).
- **Admission keeps the engine's gates.** A workflow's component schedules `admitPoolWork` after each change that can
  make a task runnable, such as a new task, a finished step, or a change to its budgets, run limit or pause
  ([`schedulePoolAdmission`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/component/engine.ts#L549-L560)).
  Nothing is admitted while the organization is paused or the workflow has an unbound resource, and agent steps wait
  while the spending limit holds
  ([`admitWorkflowPoolTasks`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/src/workflows/pool-admission.ts#L79-L118)).
  The component's `admissiblePoolTasks` query picks only tasks within the workflow's agent and CPU budgets and run
  limits, never a retry before its `notBefore` time
  ([`admissiblePoolTasks`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/component/worker.ts#L458-L685)),
  and a delayed retry schedules `releaseRetries` for when it is due
  ([retry](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/component/engine.ts#L2167-L2172)).
  Each transaction admits up to 16 tasks, and one wakeup chains at most 16 batches
  ([batches](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/src/workflows/pool-admission.ts#L12-L16)).
- **A task waits in the pool once per step.** `enqueueTask` looks up a queued or assigned pool task for the same
  workflow, task and step, or a claimed one for the same attempt, by the `by_workflow_task_step_status` index and
  returns it instead of adding another, so admitting a task again makes no duplicate
  ([`findActivePoolTask`](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/component/workerPool.ts#L770-L805)).
  Each admitted task carries its step's `<repo>#<branch>` affinity key, which the pool matches against machines
  holding that branch warm
  ([README](https://github.com/jive-sh/workflow-platform/blob/360730b4504e3b2e05d474f691681b32645dbe30/README.md#L1787-L1790)).

**Decided, not built:** the rest of
[jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42).

- **No organization turns admission on.** `jive-abstract-organization` still declares `@jive-sh/workflow-platform`
  `^7.3.0` as its peer
  ([package.json](https://github.com/jive-sh/jive-abstract-organization/blob/37c426f1c8844258351a92e399371081311b0819/package.json#L8-L9)),
  and jive-sh's own organization declares no runner groups and still pins `@jive-sh/workflow-platform` `6.13.1`
  ([jive-sh/organization](https://github.com/jive-sh/organization/blob/50e4657c4066cd694b55ee2df76c05cc4a02687e/package.json#L11)).
  No deployment passes `maybeWorkerPoolEnqueue`, so every engine task still reaches workers through `take`.
- **Nothing starts the pool's worker loop yet.** The platform's launcher doesn't set `JIVE_WORKER_POOL_MODULE` or
  `JIVE_RUNNER_GROUP` on the machines it starts, and the `jive` command that connects laptops and cloud machines to the
  pool is not built.

## Seeing a workflow

**Built** (`@jive-sh/workflow-platform` dashboard, 3.0 and later,
[dashboard README](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/dashboard/README.md)).
`mountActivity` draws one workflow's diagram as an activity diagram, and `mountWorkflowInspection` mounts the
inspection panel beside it:

- the tasks at every step and line now (**In progress**), or where finished tasks went and how long they took
  (**Finished**);
- each decision and agent step's model group, with the active model and connector. Since 8.14.1 an open model panel
  stays beside its stack when the canvas is resized while the stack is panned out of view
  ([jive-sh/workflow-platform#116](https://github.com/jive-sh/workflow-platform/issues/116),
  [`refitStackView`](https://github.com/jive-sh/workflow-platform/blob/c9cacaa34669ac099af7bbe6e101d2b98834eae8/dashboard/activity-tooltip.ts#L93-L120));
- a pie splitting the current tasks, time, tokens or cost across the steps;
- a panel for the step or line selected: its tasks, stats, latest runs and transcripts.

The Jive app's Workflows tab shows each installed workflow this way, read from the organization's own server.

## Reviewing a workflow: proposals and comments

**Built.** People review a workflow on its diagram, and the workflow that answers comments is itself a Jive workflow.

- **Proposals** (`jive-abstract-organization` 0.9.0): a proposal is another definition of one of the organization's
  workflows, kept under a ref (a branch name or `pull/<number>`) beside the version it runs. It is drawn and commented on,
  never run. Where proposals come from (a pull request's build, a branch, an agent's design) is not decided yet
  ([README](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/README.md#L786-L803)).
  The Jive app shows **Current**, **Proposed** and, on a wide screen, **Side by side**, with what the proposal adds,
  removes and changes tagged **NEW**, **REMOVED** and **CHANGED**
  ([app README](https://github.com/jive-sh/app/blob/08473f033b5103a40086bc9faee62120f5409820/README.md#L23)).
- **Comments anchored to diagram elements** (`@jive-sh/workflow-platform` 1.8.0, `jive-abstract-organization` 0.10.0;
  since 0.111.0, on `main`, generated for an organization that sets `comments: true`): tapping a step, outcome, queue, start or end state opens
  its conversation, on the current version or on a proposal. Typing `@` tags an agent. Each new comment becomes a task
  of `jive-agentic-workflow-comment-answering`, which reacts 👀, replies or posts a plan, and carries out a plan once it
  is approved with 👍 ([how a comment is answered](https://github.com/jive-sh/app/blob/08473f033b5103a40086bc9faee62120f5409820/README.md#L264-L289)).
- **Public reviews:** [jive.sh/review/skill-refinement](https://jive.sh/review/skill-refinement) shows today's and the
  proposed skill refinement workflow to anyone, signed in or not. Tapping an element offers **Comment**, which opens
  its conversation on the `jive-sh` organization's Workflows tab
  ([app README](https://github.com/jive-sh/app/blob/08473f033b5103a40086bc9faee62120f5409820/README.md#L16)).

## Workflow step telemetry

**Built** in the [workflow platform 7.1.0 source](https://github.com/jive-sh/workflow-platform/blob/d25de97b17a6267e045c4ee6a4990b50880cac02/src/workflows/telemetry.ts#L152)
and the [organization abstraction 0.114.0 source](https://github.com/jive-sh/jive-abstract-organization/blob/188261152c2ea2ae2b2de5862baf652eb6cada65/app/workflows/telemetry.ts#L150),
which is merged but not released (npm's newest `jive-abstract-organization` is 0.107.1).

After workflow step lifecycle transitions commit, `@jive-sh/workflow-platform` constructs low-cardinality metric batches
in namespace `workflows` (`buildStepTelemetryMetrics`), and the organization's emitter
(`createObservabilityStepTelemetryEmitter`) forwards them asynchronously to the organization's connected
`observability.metric` connector (`ingestBatch`). Since `jive-abstract-organization` `0.112.0` it calls the connector
directly, with no connector-side grant. Target connection selection follows the same precedence as `connectors:on`:
explicit workflow binding, unique workflow resource binding, organization `observability` default, or the first active
connector implementing `observability.metric` `ingestBatch`. Emission is vendor-agnostic and strictly fail-open so
missing connectors, disconnected accounts, or observability outages never block or fail workflow steps.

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

**Direction** (Alex, 2026-11-27; not built). Workflows get a UI that resembles BPMN diagrams and is edited the way a
design is in Figma. The comments it takes, and tagging agents in them, are built (above).

**Decided** (2026-11-28; not built): the diagram is written by a customized bpmn-js editor. Nothing of it ships today:
the views above only read a workflow, and no editor is published. A diagram is edited in a BPMN editor such as bpmn-js,
outside Jive.

## Jive as a provider

**Direction** (Alex, 2026-11-21; not built): "long term jive will actually function as a provider, so instead of
selecting opus for example i select jive". Where a person today picks a model to do work, they would pick Jive, and
Jive would do the work as durable workflows.
