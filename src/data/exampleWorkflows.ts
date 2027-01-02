import type {
  ActivityHours,
  ActivityMeasurements,
  ActivityModel,
  ActivityRuntime,
  ActivityTask,
  ActivityWindow,
  ActivityWorkflow,
} from "@jive-sh/workflow-platform";
import { Option, Record, Schema } from "effect";

const jev = { icon: "typesafe", name: "Jev", kind: "classification" } as const;

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A statistic's figures other than the sum, which follows from how many samples it has. */
interface Percentiles {
  readonly average: number;
  readonly p50: number;
  readonly p90: number;
  readonly p99: number;
}

/** What one account charged a step's runs, by the median run. */
interface ChargeSample {
  readonly provider: string;
  readonly model: string;
  readonly median: number;
}

/** Dollars charged per call. */
interface DollarUsage extends ChargeSample {
  readonly unit: "usd";
}

/** Percentage points of one subscription window. */
interface QuotaUsage extends ChargeSample {
  readonly unit: "percent";
  readonly subscription: string;
  readonly window: string;
}

type UsageSample = DollarUsage | QuotaUsage;

/** A task in progress, by how long ago it arrived where it is. */
interface TaskSample {
  readonly id: string;
  readonly title: string;
  readonly details: string;
  readonly ageMs: number;
}

interface StepSample {
  /** The fraction of finished runs that ran this step. */
  readonly share: number;
  readonly medianMs: number;
  readonly cpuMs: number;
  readonly usage: ReadonlyArray<UsageSample>;
  readonly running: ReadonlyArray<TaskSample>;
}

interface LineSample {
  /** The fraction of finished runs that waited on this line. */
  readonly share: number;
  readonly waitMs: number;
  readonly queued: ReadonlyArray<TaskSample>;
}

interface SubscriptionSample {
  /** The subscription's place in its snapshot, shared by every choice that uses it. */
  readonly id: number;
  readonly plan: string;
  readonly windows: ReadonlyArray<{ readonly window: string; readonly remainingPercent: number; readonly resetsInMs: number }>;
}

interface ChoiceSample {
  readonly icon: string;
  readonly name: string;
  readonly connector: string;
  /** None for a connector billed per call, which reports no subscription windows. */
  readonly maybeSubscription: Option.Option<SubscriptionSample>;
}

interface ModelGroupSample {
  /** In the workflow's declared order, which the diagram matches them against. */
  readonly choices: ReadonlyArray<ChoiceSample>;
  /** The choice new tasks go to. */
  readonly active: number;
}

/** Illustrative readings for one example, keyed by its step, line, end and model group IDs. */
export interface RuntimeSample {
  /** How many runs finished the workflow in the last hour, day and week. */
  readonly finished: Readonly<Record<ActivityHours, number>>;
  readonly workflow: { readonly time: Percentiles; readonly wait: Percentiles; readonly cpu: Percentiles };
  readonly modelGroups: Readonly<Record<string, ModelGroupSample>>;
  readonly steps: Readonly<Record<string, StepSample>>;
  readonly edges: Readonly<Record<string, LineSample>>;
  /** The fraction of finished runs that ended at each end, in declared order. The last end takes what rounding leaves. */
  readonly ends: Readonly<Record<string, number>>;
}

/** The readings a workflow needs: one for each of its steps, lines, ends and model groups, and no others. */
type SampleOf<W extends ActivityWorkflow> = Omit<RuntimeSample, "modelGroups" | "steps" | "edges" | "ends"> & {
  readonly modelGroups: Readonly<Record<keyof NonNullable<W["modelGroups"]>, ModelGroupSample>>;
  readonly steps: Readonly<Record<W["steps"][number]["id"], StepSample>>;
  readonly edges: Readonly<Record<W["edges"][number]["id"], LineSample>>;
  readonly ends: Readonly<Record<NonNullable<W["ends"]>[number]["id"], number>>;
};

/** Durations and charges skew right of their median, as real step timings do. */
const skewed = (median: number): Percentiles => ({ average: median * 1.2, p50: median, p90: median * 2.4, p99: median * 5 });

/** A step's charges over every finished run: a run that skipped the step was charged nothing there. */
const acrossRuns = (median: number, share: number): Percentiles => {
  const { average, p50, p90, p99 } = skewed(median);
  return { average: average * share, p50: share >= 0.5 ? p50 : 0, p90: share >= 0.1 ? p90 : 0, p99: share >= 0.01 ? p99 : 0 };
};

const WireStats = Schema.Struct({
  total: Schema.Number,
  average: Schema.Number,
  p50: Schema.Number,
  p90: Schema.Number,
  p99: Schema.Number,
});
type SampledStats = typeof WireStats.Type;

const WireDollarUsage = Schema.Struct({
  provider: Schema.String,
  model: Schema.String,
  unit: Schema.Literal("usd"),
  stats: WireStats,
});

const WireQuotaUsage = Schema.Struct({
  provider: Schema.String,
  model: Schema.String,
  unit: Schema.Literal("percent"),
  subscription: Schema.String,
  window: Schema.String,
  stats: WireStats,
});

const WireUsage = Schema.Union([WireDollarUsage, WireQuotaUsage]);
type SampledUsage = typeof WireUsage.Type;

/** A snapshot window as `@jive-sh/workflow-platform` reads it, encoding absent measurements as null at the wire boundary. */
const WireWindow = Schema.Struct({
  count: Schema.Number,
  completed: Schema.Number,
  finishedThrough: Schema.OptionFromOptionalKey(Schema.Number),
  time: Schema.OptionFromNullOr(WireStats),
  wait: Schema.OptionFromNullOr(WireStats),
  cpu: Schema.OptionFromNullOr(WireStats),
  usage: Schema.OptionFromNullOr(Schema.Array(WireUsage)),
});

const encodeWindow = (input: typeof WireWindow.Type): ActivityWindow => Schema.encodeSync(WireWindow)(input);

const statsOf = (count: number, percentiles: Percentiles): SampledStats => ({ total: percentiles.average * count, ...percentiles });

/** Statistics of a window's samples; none for a window with none, as the platform's own summary reports it. */
const sampledStats = (count: number, percentiles: Percentiles): Option.Option<SampledStats> =>
  count > 0 ? Option.some(statsOf(count, percentiles)) : Option.none();

const usageStats = (usage: UsageSample, stats: SampledStats): SampledUsage =>
  usage.unit === "usd"
    ? { provider: usage.provider, model: usage.model, unit: "usd", stats }
    : { provider: usage.provider, model: usage.model, unit: "percent", subscription: usage.subscription, window: usage.window, stats };

/** A window's charges; none where nothing was charged, as the platform's own summary reports it. */
const sampledUsage = (count: number, rows: ReadonlyArray<SampledUsage>): Option.Option<ReadonlyArray<SampledUsage>> =>
  count > 0 && rows.length > 0 ? Option.some(rows) : Option.none();

const inWindows = (window: (hours: ActivityHours) => ActivityWindow): ActivityMeasurements["windows"] => ({
  1: window(1),
  24: window(24),
  168: window(168),
});

/**
 * A snapshot of an example as the workflow platform would report it at `asOf`, in Unix milliseconds. The homepage has no
 * organization to measure, so its examples show these readings. Only the figures a card or line shows are sampled; the
 * others are sent as unknown.
 */
export const sampleRuntime = (sample: RuntimeSample, asOf: number): ActivityRuntime => {
  const taskAt = ({ id, title, details, ageMs }: TaskSample): ActivityTask => ({ id, title, details, since: asOf - ageMs });
  /** How many of the runs that finished in a window came through a place. */
  const through = (hours: ActivityHours, share: number): number => Math.round(sample.finished[hours] * share);
  const steps = Object.entries(sample.steps);
  const lines = Object.entries(sample.edges);
  const ends = Object.entries(sample.ends);
  const priorEnds = ends.slice(0, -1);

  const choiceAt = ({ icon, name, connector, maybeSubscription }: ChoiceSample): ActivityModel =>
    Option.match(maybeSubscription, {
      onNone: (): ActivityModel => ({ icon, name, connector, windows: [] }),
      onSome: ({ id, plan, windows }): ActivityModel => ({
        icon,
        name,
        connector,
        subscription: { id, plan },
        windows: windows.map(({ window, remainingPercent, resetsInMs }) => ({ window, remainingPercent, resetsAt: asOf + resetsInMs })),
      }),
    });

  const stepAt = (step: StepSample): ActivityMeasurements => ({
    running: step.running.map(taskAt),
    queued: [],
    windows: inWindows((hours) => {
      const count = through(hours, step.share);
      const usageRows = step.usage.map((row) => usageStats(row, statsOf(count, skewed(row.median))));
      return encodeWindow({
        count,
        completed: count,
        finishedThrough: Option.some(count),
        time: sampledStats(count, skewed(step.medianMs)),
        wait: Option.none(),
        cpu: sampledStats(count, skewed(step.cpuMs)),
        usage: sampledUsage(count, usageRows),
      });
    }),
  });

  const lineAt = (line: LineSample): ActivityMeasurements => ({
    running: [],
    queued: line.queued.map(taskAt),
    windows: inWindows((hours) => {
      const count = through(hours, line.share);
      return encodeWindow({
        count,
        completed: count,
        finishedThrough: Option.some(count),
        time: Option.none(),
        wait: sampledStats(count, skewed(line.waitMs)),
        cpu: Option.none(),
        usage: Option.none(),
      });
    }),
  });

  /** The runs the other ends leave, so the ends add up to every run that finished. */
  const remainder = (hours: ActivityHours): number => sample.finished[hours] - priorEnds.reduce((sum, [, share]) => sum + through(hours, share), 0);
  const endAt = (share: number, index: number): ActivityMeasurements => ({
    running: [],
    queued: [],
    windows: inWindows((hours) => {
      const count = index < ends.length - 1 ? through(hours, share) : remainder(hours);
      return encodeWindow({
        count,
        completed: count,
        finishedThrough: Option.none(),
        time: Option.none(),
        wait: Option.none(),
        cpu: Option.none(),
        usage: Option.none(),
      });
    }),
  });

  const workflowWindow = (hours: ActivityHours): ActivityWindow => {
    const finished = sample.finished[hours];
    const usage = steps.flatMap(([, step]) =>
      through(hours, step.share) > 0 ? step.usage.map((row) => usageStats(row, statsOf(finished, acrossRuns(row.median, step.share)))) : [],
    );
    return encodeWindow({
      count: finished,
      completed: finished,
      finishedThrough: Option.none(),
      time: sampledStats(finished, sample.workflow.time),
      wait: sampledStats(finished, sample.workflow.wait),
      cpu: sampledStats(finished, sample.workflow.cpu),
      usage: sampledUsage(finished, usage),
    });
  };

  return {
    asOf,
    modelGroups: Record.map(sample.modelGroups, ({ choices, active }) => ({ choices: choices.map(choiceAt), active })),
    workflow: {
      running: steps.flatMap(([, step]) => step.running.map(taskAt)),
      queued: lines.flatMap(([, line]) => line.queued.map(taskAt)),
      windows: inWindows(workflowWindow),
    },
    steps: Record.map(sample.steps, stepAt),
    edges: Record.map(sample.edges, lineAt),
    ends: Object.fromEntries(ends.map(([id, share], index): [string, ActivityMeasurements] => [id, endAt(share, index)])),
  };
};

export interface ExampleWorkflow {
  readonly id: string;
  readonly tab: string;
  readonly domain: string;
  readonly summary: string;
  readonly workflow: ActivityWorkflow;
  /** Illustrative readings, since the homepage has no organization to measure. */
  readonly sample: RuntimeSample;
}

type ExampleOf<W extends ActivityWorkflow> = Omit<ExampleWorkflow, "workflow" | "sample"> & { readonly workflow: W; readonly sample: SampleOf<W> };

/** An example whose readings name exactly its workflow's steps, lines, ends and model groups, checked as it is written. */
const example = <const W extends ActivityWorkflow>(input: ExampleOf<W>): ExampleOf<W> => input;

// Each snapshot numbers its subscriptions from zero. No example uses Claude Max and Claude Team together.
const claudeMax: SubscriptionSample = {
  id: 0,
  plan: "Claude Max",
  windows: [
    { window: "5-hour", remainingPercent: 58, resetsInMs: 2 * HOUR + 5 * MINUTE },
    { window: "weekly", remainingPercent: 44, resetsInMs: 3 * DAY + 7 * HOUR },
  ],
};
const chatGptPro: SubscriptionSample = {
  id: 1,
  plan: "ChatGPT Pro",
  windows: [
    { window: "5-hour", remainingPercent: 93, resetsInMs: 3 * HOUR + 40 * MINUTE },
    { window: "weekly", remainingPercent: 81, resetsInMs: 5 * DAY + 2 * HOUR },
  ],
};
const claudeTeam: SubscriptionSample = {
  id: 0,
  plan: "Claude Team",
  windows: [
    { window: "5-hour", remainingPercent: 71, resetsInMs: HOUR + 25 * MINUTE },
    { window: "weekly", remainingPercent: 62, resetsInMs: 4 * DAY + 9 * HOUR },
  ],
};

const jevChoice: ChoiceSample = { icon: jev.icon, name: jev.name, connector: "Jive", maybeSubscription: Option.none() };

/** What one run charges Jev, in US dollars. */
const jevUsage = (median: number): ReadonlyArray<UsageSample> => [{ provider: "TypeSafe", model: jev.name, unit: "usd", median }];

/** What one run charges a subscription's 5-hour and weekly windows, in percentage points. */
const quotaUsage = (input: {
  readonly provider: string;
  readonly model: string;
  readonly subscription: SubscriptionSample;
  readonly fiveHour: number;
  readonly weekly: number;
}): ReadonlyArray<UsageSample> => {
  const { provider, model, subscription, fiveHour, weekly } = input;
  return [
    { provider, model, unit: "percent", subscription: subscription.plan, window: "5-hour", median: fiveHour },
    { provider, model, unit: "percent", subscription: subscription.plan, window: "weekly", median: weekly },
  ];
};

export const EXAMPLE_WORKFLOWS: readonly [ExampleWorkflow, ...ExampleWorkflow[]] = [
  example({
    id: "pr-reviewer",
    tab: "PR Reviewer",
    domain: "Engineering",
    summary:
      "Static checks and a lightweight classifier handle routine PRs deterministically; a frontier model runs only when architecture or security risk is detected.",
    workflow: {
      id: "pr-reviewer",
      title: "PR Reviewer",
      modelGroups: {
        triage: {
          kind: "decision",
          title: "Risk classifier",
          choices: [{ icon: jev.icon, name: jev.name }],
        },
        review: {
          kind: "agent",
          title: "Deep review",
          choices: [
            { icon: "anthropic", name: "Claude Opus" },
            { icon: "openai", name: "GPT-5" },
          ],
        },
      },
      inputs: [{ id: "prOpened", name: "event", resource: "git-host", eventTypes: ["pull_request.opened"] }],
      steps: [
        {
          id: "staticChecks",
          kind: "code",
          title: "Fetch diff & static checks",
          description: "Reads the PR diff, checks changed paths against CODEOWNERS, and verifies CI lint/test status.",
          effects: [{ op: "action", resource: "git-host", name: "getDiff" }],
        },
        {
          id: "classifyRisk",
          kind: "decision",
          title: "Classify change risk",
          description: "Routes docs, lockfiles, and mechanical changes directly to fast-path approval; flags auth, schema, or API changes for deep review.",
          question: "Does this PR need an architectural or security review?",
          modelGroup: "triage",
          models: [jev],
        },
        {
          id: "autoApprove",
          kind: "code",
          title: "Approve routine PR",
          description: "Posts a concise diff summary and approves with zero LLM tokens spent.",
          effects: [{ op: "action", resource: "git-host", name: "submitReview" }],
        },
        {
          id: "deepReview",
          kind: "agent",
          title: "Review architecture & security",
          description: "Inspects high-risk diffs against repository invariants and flags concrete defects with line citations.",
          modelGroup: "review",
          models: [
            { icon: "anthropic", name: "Claude Opus" },
            { icon: "openai", name: "GPT-5" },
          ],
        },
        {
          id: "postReview",
          kind: "code",
          title: "Publish review & check run",
          description: "Attaches inline comments and sets the required GitHub check status.",
          effects: [{ op: "action", resource: "git-host", name: "submitReview" }],
        },
      ],
      edges: [
        { id: "e1", from: "prOpened", to: "staticChecks" },
        { id: "e2", from: "staticChecks", to: "classifyRisk", guard: "checked" },
        { id: "e3", from: "classifyRisk", to: "autoApprove", guard: "routine" },
        { id: "e4", from: "classifyRisk", to: "deepReview", guard: "high risk" },
        { id: "e5", from: "deepReview", to: "postReview", guard: "findings ready" },
        { id: "e6", from: "autoApprove", to: "approved", guard: "approved" },
        { id: "e7", from: "postReview", to: "approved", guard: "clean" },
        { id: "e8", from: "postReview", to: "changesRequested", guard: "issues found" },
      ],
      ends: [
        { id: "approved", title: "Approved" },
        { id: "changesRequested", title: "Changes requested" },
      ],
    },
    sample: {
      finished: { 1: 46, 24: 612, 168: 3874 },
      workflow: {
        time: { average: 94 * SECOND, p50: 19 * SECOND, p90: 5 * MINUTE + 10 * SECOND, p99: 9 * MINUTE + 40 * SECOND },
        wait: { average: 14 * SECOND, p50: 2 * SECOND, p90: 45 * SECOND, p99: 2 * MINUTE + 10 * SECOND },
        cpu: { average: 4.1 * SECOND, p50: 3.6 * SECOND, p90: 6.2 * SECOND, p99: 11 * SECOND },
      },
      modelGroups: {
        triage: { choices: [jevChoice], active: 0 },
        review: {
          choices: [
            { icon: "anthropic", name: "Claude Opus", connector: "Engineering", maybeSubscription: Option.some(claudeMax) },
            { icon: "openai", name: "GPT-5", connector: "Engineering", maybeSubscription: Option.some(chatGptPro) },
          ],
          active: 0,
        },
      },
      steps: {
        staticChecks: {
          share: 1,
          medianMs: 14 * SECOND,
          cpuMs: 3.1 * SECOND,
          usage: [],
          running: [
            { id: "acme/web#2291", title: "Bump eslint-plugin-react to 7.37.5", details: "acme/web · 2 files", ageMs: 9 * SECOND },
            { id: "acme/api#4817", title: "Add idempotency keys to the refund endpoint", details: "acme/api · 11 files", ageMs: 4 * SECOND },
          ],
        },
        classifyRisk: {
          share: 1,
          medianMs: 850,
          cpuMs: 60,
          usage: jevUsage(0.00004),
          running: [{ id: "acme/docs#903", title: "Fix broken links in the onboarding guide", details: "acme/docs · 3 files", ageMs: 700 }],
        },
        autoApprove: { share: 0.71, medianMs: 1.6 * SECOND, cpuMs: 200, usage: [], running: [] },
        deepReview: {
          share: 0.29,
          medianMs: 3 * MINUTE + 50 * SECOND,
          cpuMs: 1.4 * SECOND,
          usage: quotaUsage({ provider: "Anthropic", model: "Claude Opus", subscription: claudeMax, fiveHour: 1.8, weekly: 0.16 }),
          running: [
            {
              id: "acme/api#4809",
              title: "Rotate webhook signing keys without downtime",
              details: "acme/api · 14 files · auth",
              ageMs: 2 * MINUTE + 40 * SECOND,
            },
          ],
        },
        postReview: { share: 0.29, medianMs: 2.2 * SECOND, cpuMs: 250, usage: [], running: [] },
      },
      edges: {
        e1: {
          share: 1,
          waitMs: 1.1 * SECOND,
          queued: [{ id: "acme/mobile#1552", title: "Cache avatar images on the device", details: "acme/mobile · 6 files", ageMs: SECOND }],
        },
        e2: { share: 1, waitMs: 300, queued: [] },
        e3: { share: 0.71, waitMs: 400, queued: [] },
        e4: {
          share: 0.29,
          waitMs: 35 * SECOND,
          queued: [{ id: "acme/billing#733", title: "Migrate invoices to bigint IDs", details: "acme/billing · 9 files · schema", ageMs: 22 * SECOND }],
        },
        e5: { share: 0.29, waitMs: 500, queued: [] },
        e6: { share: 0.71, waitMs: 200, queued: [] },
        e7: { share: 0.168, waitMs: 200, queued: [] },
        e8: { share: 0.122, waitMs: 200, queued: [] },
      },
      ends: { approved: 0.878, changesRequested: 0.122 },
    },
  }),
  example({
    id: "dependency-rollout",
    tab: "Dependency Rollouts",
    domain: "Platform & Polyrepo",
    summary:
      "Every green release propagates across independent repositories with zero agent tokens. An agent wakes up only when a breaking change fails tests.",
    workflow: {
      id: "dependency-rollout",
      title: "Dependency Rollouts",
      modelGroups: {
        migration: {
          kind: "agent",
          title: "Migration assistant",
          choices: [
            { icon: "anthropic", name: "Claude Sonnet" },
            { icon: "openai", name: "Codex" },
          ],
        },
      },
      inputs: [{ id: "pkgPublished", name: "event", resource: "package-registry", eventTypes: ["package.published"] }],
      steps: [
        {
          id: "prepareLockfiles",
          kind: "code",
          title: "Resolve dependents & lockfiles",
          description: "Finds every repository depending on the package, pins the new version, and prepares reproducible lockfiles.",
          effects: [{ op: "action", resource: "git-host", name: "prepareLockfile" }],
        },
        {
          id: "runAudit",
          kind: "code",
          title: "Run typecheck & tests",
          description: "Executes each downstream repository's build and test suite in isolated compute.",
          effects: [{ op: "action", resource: "compute", name: "runAudit" }],
        },
        {
          id: "promoteVersionSet",
          kind: "code",
          title: "Promote version set",
          description: "Opens coordinated update PRs and advances the live version set automatically.",
          effects: [{ op: "action", resource: "git-host", name: "openPullRequest" }],
        },
        {
          id: "diagnoseBreakage",
          kind: "agent",
          title: "Draft migration patch",
          description: "Reads the failing test output and upstream changelog to propose a minimal compatibility patch.",
          modelGroup: "migration",
          models: [
            { icon: "anthropic", name: "Claude Sonnet" },
            { icon: "openai", name: "Codex" },
          ],
        },
        {
          id: "maintainerReview",
          kind: "human",
          title: "Maintainer approval",
          description: "Package owner reviews the proposed migration PR before merging across downstream repos.",
        },
      ],
      edges: [
        { id: "d1", from: "pkgPublished", to: "prepareLockfiles" },
        { id: "d2", from: "prepareLockfiles", to: "runAudit", guard: "prepared" },
        { id: "d3", from: "runAudit", to: "promoteVersionSet", guard: "green" },
        { id: "d4", from: "runAudit", to: "diagnoseBreakage", guard: "failed" },
        { id: "d5", from: "diagnoseBreakage", to: "maintainerReview", guard: "patch drafted" },
        { id: "d6", from: "promoteVersionSet", to: "rolledOut", guard: "promoted" },
        { id: "d7", from: "maintainerReview", to: "rolledOut", guard: "merged" },
        { id: "d8", from: "maintainerReview", to: "held", guard: "held back" },
      ],
      ends: [
        { id: "rolledOut", title: "Rolled out" },
        { id: "held", title: "Held for major release" },
      ],
    },
    sample: {
      finished: { 1: 11, 24: 184, 168: 1207 },
      workflow: {
        // The few runs that wait for a maintainer make the tail hours long.
        time: { average: 15 * MINUTE, p50: 3 * MINUTE + 58 * SECOND, p90: 4 * MINUTE + 50 * SECOND, p99: 3 * HOUR + 5 * MINUTE },
        wait: { average: 35 * SECOND, p50: 28 * SECOND, p90: 65 * SECOND, p99: 2 * MINUTE + 40 * SECOND },
        cpu: { average: 3 * MINUTE, p50: 2 * MINUTE + 58 * SECOND, p90: 3 * MINUTE + 40 * SECOND, p99: 5 * MINUTE + 10 * SECOND },
      },
      modelGroups: {
        migration: {
          choices: [
            { icon: "anthropic", name: "Claude Sonnet", connector: "Engineering", maybeSubscription: Option.some(claudeMax) },
            { icon: "openai", name: "Codex", connector: "Engineering", maybeSubscription: Option.some(chatGptPro) },
          ],
          active: 0,
        },
      },
      steps: {
        prepareLockfiles: { share: 1, medianMs: 16 * SECOND, cpuMs: 9 * SECOND, usage: [], running: [] },
        runAudit: {
          share: 1,
          medianMs: 3 * MINUTE + 35 * SECOND,
          cpuMs: 2 * MINUTE + 50 * SECOND,
          usage: [],
          running: [
            { id: "acme/web", title: "effect 4.2.3 → 4.2.4", details: "acme/web · typecheck and 1,284 tests", ageMs: MINUTE + 50 * SECOND },
            { id: "acme/api", title: "effect 4.2.3 → 4.2.4", details: "acme/api · typecheck and 2,016 tests", ageMs: MINUTE + 12 * SECOND },
            { id: "acme/worker", title: "effect 4.2.3 → 4.2.4", details: "acme/worker · typecheck and 412 tests", ageMs: 38 * SECOND },
          ],
        },
        promoteVersionSet: { share: 0.93, medianMs: 5 * SECOND, cpuMs: 400, usage: [], running: [] },
        diagnoseBreakage: {
          share: 0.07,
          medianMs: 6 * MINUTE + 20 * SECOND,
          cpuMs: 2.1 * SECOND,
          usage: quotaUsage({ provider: "Anthropic", model: "Claude Sonnet", subscription: claudeMax, fiveHour: 1.1, weekly: 0.09 }),
          running: [{ id: "acme/billing", title: "effect 4.2.3 → 4.2.4", details: "acme/billing · 3 failing tests", ageMs: 4 * MINUTE + 10 * SECOND }],
        },
        maintainerReview: {
          share: 0.07,
          medianMs: 2 * HOUR + 40 * MINUTE,
          cpuMs: 0,
          usage: [],
          running: [
            {
              id: "acme/mobile",
              title: "zod 3 → 4 migration patch",
              details: "acme/mobile · waiting for a package owner",
              ageMs: HOUR + 12 * MINUTE,
            },
          ],
        },
      },
      edges: {
        d1: { share: 1, waitMs: 1.5 * SECOND, queued: [] },
        d2: {
          share: 1,
          waitMs: 25 * SECOND,
          queued: [
            { id: "acme/docs", title: "effect 4.2.3 → 4.2.4", details: "acme/docs · waiting for compute", ageMs: 20 * SECOND },
            { id: "acme/cli", title: "effect 4.2.3 → 4.2.4", details: "acme/cli · waiting for compute", ageMs: 14 * SECOND },
          ],
        },
        d3: { share: 0.93, waitMs: 800, queued: [] },
        d4: { share: 0.07, waitMs: 40 * SECOND, queued: [] },
        d5: { share: 0.07, waitMs: SECOND, queued: [] },
        d6: { share: 0.93, waitMs: 200, queued: [] },
        d7: { share: 0.056, waitMs: 200, queued: [] },
        d8: { share: 0.014, waitMs: 200, queued: [] },
      },
      ends: { rolledOut: 0.986, held: 0.014 },
    },
  }),
  example({
    id: "support-triage",
    tab: "Support Triage",
    domain: "Customer Support",
    summary: "Hydrates customer context deterministically, classifies severity with Jev, resolves known questions cleanly, and pages engineering on real bugs.",
    workflow: {
      id: "support-triage",
      title: "Support Triage",
      modelGroups: {
        routing: {
          kind: "decision",
          title: "Ticket classifier",
          choices: [{ icon: jev.icon, name: jev.name }],
        },
        drafting: {
          kind: "agent",
          title: "Reply drafting",
          choices: [{ icon: "anthropic", name: "Claude Sonnet" }],
        },
      },
      inputs: [{ id: "ticketCreated", name: "event", resource: "helpdesk", eventTypes: ["ticket.created"] }],
      steps: [
        {
          id: "hydrateContext",
          kind: "code",
          title: "Lookup account & telemetry",
          description: "Fetches the customer's plan, recent errors, and deployment state through scoped read-only connectors.",
          effects: [{ op: "action", resource: "observability", name: "queryRecentErrors" }],
        },
        {
          id: "classifyTicket",
          kind: "decision",
          title: "Classify issue & urgency",
          description: "Separates product questions from reproducible regressions and active incidents.",
          question: "Is this a known how-to question or a product incident?",
          modelGroup: "routing",
          models: [jev],
        },
        {
          id: "draftReply",
          kind: "agent",
          title: "Draft grounded response",
          description: "Writes a concise answer grounded in docs and the customer's live account state.",
          modelGroup: "drafting",
          models: [{ icon: "anthropic", name: "Claude Sonnet" }],
        },
        {
          id: "sendReply",
          kind: "code",
          title: "Send reply & log outcome",
          description: "Posts the reply to the ticket and records feedback for ongoing skill refinement.",
          effects: [{ op: "action", resource: "helpdesk", name: "postReply" }],
        },
        {
          id: "escalateIncident",
          kind: "code",
          title: "File issue & page on-call",
          description: "Creates a structured bug report with correlated logs and notifies the on-call rotation.",
          effects: [{ op: "action", resource: "task-board", name: "createIssue" }],
        },
      ],
      edges: [
        { id: "s1", from: "ticketCreated", to: "hydrateContext" },
        { id: "s2", from: "hydrateContext", to: "classifyTicket", guard: "context loaded" },
        { id: "s3", from: "classifyTicket", to: "draftReply", guard: "known question" },
        { id: "s4", from: "classifyTicket", to: "escalateIncident", guard: "bug or outage" },
        { id: "s5", from: "draftReply", to: "sendReply", guard: "drafted" },
        { id: "s6", from: "sendReply", to: "answered", guard: "sent" },
        { id: "s7", from: "escalateIncident", to: "escalated", guard: "paged" },
      ],
      ends: [
        { id: "answered", title: "Answered" },
        { id: "escalated", title: "Escalated to on-call" },
      ],
    },
    sample: {
      finished: { 1: 31, 24: 428, 168: 2790 },
      workflow: {
        time: { average: 36 * SECOND, p50: 39 * SECOND, p90: 58 * SECOND, p99: MINUTE + 50 * SECOND },
        wait: { average: 2.1 * SECOND, p50: 1.5 * SECOND, p90: 3.8 * SECOND, p99: 9 * SECOND },
        cpu: { average: 1.1 * SECOND, p50: 1.2 * SECOND, p90: 1.6 * SECOND, p99: 2.4 * SECOND },
      },
      modelGroups: {
        routing: { choices: [jevChoice], active: 0 },
        drafting: {
          choices: [{ icon: "anthropic", name: "Claude Sonnet", connector: "Support", maybeSubscription: Option.some(claudeTeam) }],
          active: 0,
        },
      },
      steps: {
        hydrateContext: {
          share: 1,
          medianMs: 2.3 * SECOND,
          cpuMs: 180,
          usage: [],
          running: [{ id: "T-58214", title: "Can't export invoices to CSV", details: "Orchard Foods · Business plan", ageMs: 1.2 * SECOND }],
        },
        classifyTicket: { share: 1, medianMs: 650, cpuMs: 40, usage: jevUsage(0.00003), running: [] },
        draftReply: {
          share: 0.83,
          medianMs: 34 * SECOND,
          cpuMs: 900,
          usage: quotaUsage({ provider: "Anthropic", model: "Claude Sonnet", subscription: claudeTeam, fiveHour: 0.4, weekly: 0.035 }),
          running: [
            { id: "T-58209", title: "How do I rotate an API key?", details: "Kestrel Health · Team plan", ageMs: 21 * SECOND },
            { id: "T-58211", title: "Where do I change the billing email?", details: "Bluebird Labs · Pro plan", ageMs: 9 * SECOND },
          ],
        },
        sendReply: { share: 0.83, medianMs: 1.1 * SECOND, cpuMs: 90, usage: [], running: [] },
        escalateIncident: {
          share: 0.17,
          medianMs: 3.4 * SECOND,
          cpuMs: 210,
          usage: [],
          running: [
            {
              id: "T-58207",
              title: "Webhooks stopped arriving after 09:40 UTC",
              details: "Lumen Freight · Enterprise plan · 38 failed deliveries",
              ageMs: 2 * SECOND,
            },
          ],
        },
      },
      edges: {
        s1: {
          share: 1,
          waitMs: 700,
          queued: [{ id: "T-58215", title: "Dashboard charts are blank in Safari", details: "Tidewater Studio · Pro plan", ageMs: 600 }],
        },
        s2: { share: 1, waitMs: 150, queued: [] },
        s3: { share: 0.83, waitMs: 250, queued: [] },
        s4: { share: 0.17, waitMs: 200, queued: [] },
        s5: { share: 0.83, waitMs: 300, queued: [] },
        s6: { share: 0.83, waitMs: 100, queued: [] },
        s7: { share: 0.17, waitMs: 100, queued: [] },
      },
      ends: { answered: 0.83, escalated: 0.17 },
    },
  }),
  example({
    id: "invoice-reconciliation",
    tab: "Invoice Reconciliation",
    domain: "Finance & Ops",
    summary:
      "Runs on a daily schedule—reconciling bank transactions deterministically, calling a classifier only on ambiguous memos, and routing anomalies to finance.",
    workflow: {
      id: "invoice-reconciliation",
      title: "Invoice Reconciliation",
      modelGroups: {
        matching: {
          kind: "decision",
          title: "Memo matcher",
          choices: [{ icon: jev.icon, name: jev.name }],
        },
      },
      inputs: [{ id: "dailyClose", name: "timer", schedule: "Daily 08:00 UTC" }],
      steps: [
        {
          id: "pullFeeds",
          kind: "code",
          title: "Pull bank & ledger feeds",
          description: "Fetches settled transactions and open invoices from the accounting and banking connectors.",
          effects: [{ op: "action", resource: "ledger", name: "listUnmatched" }],
        },
        {
          id: "exactMatch",
          kind: "code",
          title: "Match by invoice ID & amount",
          description: "Deterministically reconciles exact invoice-number and amount pairs with zero model calls.",
        },
        {
          id: "classifyAmbiguous",
          kind: "decision",
          title: "Verify ambiguous memos",
          description: "Checks remaining wire memos and partial payments against open vendor invoices.",
          question: "Does this transaction match an open invoice with high confidence?",
          modelGroup: "matching",
          models: [jev],
        },
        {
          id: "postEntries",
          kind: "code",
          title: "Post journal entries",
          description: "Marks matched invoices paid and writes auditable journal entries to the general ledger.",
          effects: [{ op: "action", resource: "ledger", name: "postJournalEntry" }],
        },
        {
          id: "controllerReview",
          kind: "human",
          title: "Controller sign-off",
          description: "Finance reviews unmatched charges, duplicates, or amount mismatches before closing the period.",
        },
      ],
      edges: [
        { id: "f1", from: "dailyClose", to: "pullFeeds" },
        { id: "f2", from: "pullFeeds", to: "exactMatch", guard: "fetched" },
        { id: "f3", from: "exactMatch", to: "postEntries", guard: "exact match" },
        { id: "f4", from: "exactMatch", to: "classifyAmbiguous", guard: "unmatched" },
        { id: "f5", from: "classifyAmbiguous", to: "postEntries", guard: "matched" },
        { id: "f6", from: "classifyAmbiguous", to: "controllerReview", guard: "anomaly" },
        { id: "f7", from: "postEntries", to: "reconciled", guard: "posted" },
        { id: "f8", from: "controllerReview", to: "reconciled", guard: "approved" },
        { id: "f9", from: "controllerReview", to: "flagged", guard: "disputed" },
      ],
      ends: [
        { id: "reconciled", title: "Reconciled" },
        { id: "flagged", title: "Flagged for follow-up" },
      ],
    },
    sample: {
      // One task per bank transaction, all admitted by the 08:00 UTC close: the last hour usually has none.
      finished: { 1: 0, 24: 1284, 168: 6420 },
      workflow: {
        // The few transactions that wait for the controller make the tail hours long.
        time: { average: 9 * MINUTE + 40 * SECOND, p50: 6 * MINUTE + 5 * SECOND, p90: 10 * MINUTE + 30 * SECOND, p99: 4 * HOUR + 10 * MINUTE },
        wait: { average: 5 * MINUTE + 50 * SECOND, p50: 5 * MINUTE + 40 * SECOND, p90: 10 * MINUTE + 20 * SECOND, p99: 11 * MINUTE },
        cpu: { average: 250, p50: 230, p90: 310, p99: 420 },
      },
      modelGroups: {
        matching: { choices: [jevChoice], active: 0 },
      },
      steps: {
        pullFeeds: { share: 1, medianMs: 900, cpuMs: 120, usage: [], running: [] },
        exactMatch: { share: 1, medianMs: 40, cpuMs: 30, usage: [], running: [] },
        classifyAmbiguous: { share: 0.19, medianMs: 700, cpuMs: 40, usage: jevUsage(0.00005), running: [] },
        postEntries: { share: 0.988, medianMs: 350, cpuMs: 60, usage: [], running: [] },
        controllerReview: {
          share: 0.012,
          medianMs: 4 * HOUR + 30 * MINUTE,
          cpuMs: 0,
          usage: [],
          running: [
            {
              id: "TXN-20270102-0418",
              title: "Wire from Harbor Supply Co. · $18,420.00",
              details: "No open invoice matches the amount",
              ageMs: HOUR + 35 * MINUTE,
            },
            {
              id: "TXN-20270102-0977",
              title: "Card refund · $2,140.50",
              details: "Possible duplicate of TXN-20261231-1104",
              ageMs: HOUR + 35 * MINUTE,
            },
            {
              id: "TXN-20270102-1203",
              title: "ACH from Meridian Tools · $7,980.00",
              details: "Memo names two invoices; the amounts differ by $40.00",
              ageMs: HOUR + 35 * MINUTE,
            },
          ],
        },
      },
      edges: {
        f1: { share: 1, waitMs: 5 * MINUTE + 40 * SECOND, queued: [] },
        f2: { share: 1, waitMs: 40, queued: [] },
        f3: { share: 0.81, waitMs: 30, queued: [] },
        f4: { share: 0.19, waitMs: 60, queued: [] },
        f5: { share: 0.178, waitMs: 50, queued: [] },
        f6: { share: 0.012, waitMs: 100, queued: [] },
        f7: { share: 0.988, waitMs: 50, queued: [] },
        f8: { share: 0.009, waitMs: 50, queued: [] },
        f9: { share: 0.003, waitMs: 50, queued: [] },
      },
      ends: { reconciled: 0.997, flagged: 0.003 },
    },
  }),
];
