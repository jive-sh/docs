import type { ActivityWorkflow } from "@jive-sh/workflow-platform";

const jev = { icon: "typesafe", name: "Jev", kind: "classification" } as const;

export interface ExampleWorkflow {
  readonly id: string;
  readonly tab: string;
  readonly domain: string;
  readonly summary: string;
  readonly workflow: ActivityWorkflow;
}

export const EXAMPLE_WORKFLOWS: ReadonlyArray<ExampleWorkflow> = [
  {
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
  },
  {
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
  },
  {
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
  },
  {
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
  },
];
