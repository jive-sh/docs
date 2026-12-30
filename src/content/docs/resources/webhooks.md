---
title: Webhooks
description: How connectors receive events from outside systems across individual accounts, custom apps, and shared Jive apps using secret-free declarative edge anti-spam verification, durable outbox delivery, and immutable organization domains.
---

Outside systems such as GitHub, Slack, Stripe, and Linear notify Jive when something changes—a pull request opens, a
message arrives, or an issue moves. Connectors receive those notifications, verify who sent them, and convert them into
typed resource events that start or advance [workflows](/workflows/).

Jive separates webhook reception from workflow logic so that:

- an organization chooses how much infrastructure and key custody it wants to manage through three connection modes;
- Jive's shared edge (`webhook.api.jive.sh`) holds **zero connector webhook secrets** and filters multi-tenant traffic
  using generic, non-secret `edgeVerify` anti-spam rules without running arbitrary connector code;
- organizations keep stable webhook endpoints even when their underlying Convex deployment changes; and
- workflows subscribe only to generic resource-provider events, never to a specific connector or webhook format.

**Status:** This architecture is **Decided** and is being rolled out across `@jive-sh/edge`,
`jive-abstract-backend-cloudflare`, `jive-abstract-resource-provider`, `jive-abstract-connector`,
`jive-abstract-organization`, and `@jive-sh/workflow-platform`. Existing connectors currently run OAuth, device sign-in,
and resource operations on each organization's Convex server ([Connecting an account](/resources/connect/)); secret-free
shared edge ingress, durable outbox delivery, and Alchemy-based Worker package indexing are being implemented alongside
it.

## Connection modes and key custody

A connector can offer up to three connection modes. Each mode decides where webhook traffic enters, who holds the
signing secret, and how events reach the organization's Convex server.

| Mode | How the user connects | Who holds the webhook secret | Traffic path |
| --- | --- | --- | --- |
| `individual-account` | Personal OAuth sign-in | Organization's connector (per-repository webhook secret sealed in the org's Convex server when admin access is available) | Direct to `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`, or polled directly by the organization's connector. Zero Jive edge traffic. |
| `custom-app` | Organization registers its own app on the outside system (such as its own GitHub App or Slack App) | Organization's connector, sealed inside the organization's Convex server | Provider posts directly to `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`. Bypasses Jive's edge completely. |
| `jive-app` | Organization installs a shared multi-tenant app operated by Jive | `webhook.api.jive.sh` holds **zero connector webhook secrets**; org connectors verify provider HMAC signatures using org-sealed secrets where applicable. Custody of Jive-owned shared app private keys and shared webhook secrets is tracked as an open follow-up design decision. | Provider posts to `https://webhook.api.jive.sh/<connector>`. The edge runs non-secret `edgeVerify` anti-spam checks, persists the raw delivery to D1 `webhook_outbox`, returns `202 Accepted`, and forwards to `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`, where the org's connector verifies the provider signature itself. |

### `individual-account`

A person connects with a personal OAuth sign-in rather than installing a multi-tenant app. No webhook traffic crosses
Jive's edge. Because a personal sign-in does not have a single app-wide webhook subscription, the connector mimics
event listening in two ways:

1. **Programmatic per-repository webhooks** on repositories where the signed-in account has administrator access. The
   connector creates a webhook targeting `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook` and seals the
   generated webhook secret inside the organization's Convex tables.
2. **Conditional-ETag Events API polling** as a fallback on repositories where the account does not have administrator
   access. The connector stores the last `ETag` header and sends `If-None-Match` on each poll, so unchanged
   repositories return `304 Not Modified` without consuming provider rate limits.

### `custom-app`

An organization creates its own app in the outside system and configures that app's webhook URL directly to
`https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`. The app's webhook signing secret stays sealed inside the
organization's own Convex connector. Jive's shared edge never sees the request or the secret.

### `jive-app`

Jive operates a shared multi-tenant app so organizations can connect with one approval flow and no manual app
registration. Outside systems send every tenant's webhooks for that app to one shared URL at
`https://webhook.api.jive.sh/<connector>`.

By design, **`webhook.api.jive.sh` holds zero connector webhook secrets**. Rather than turning the shared edge router
into a generic secret vault, the edge enforces declarative, non-secret `edgeVerify` anti-spam rules (provider IP
allowlists, mTLS client certificates, or Ed25519 public keys), persists accepted raw deliveries to the durable D1
`webhook_outbox`, returns `202 Accepted`, and forwards the raw headers and body to
`https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`. The organization's own connector then verifies the
provider's symmetric HMAC signature itself using its org-sealed secret.

> **Open follow-up — Jive-owned `jive-app` secret custody:** A Jive-owned multi-tenant app (such as Jive's shared
> GitHub App) has an app private key and a single shared webhook secret that cannot be placed inside customer
> organization connectors. Custody for those Jive-owned app secrets is tracked as an open follow-up design decision—not
> solved by copying shared secrets into customer org connectors or turning `webhook.api.jive.sh` into a generic secret
> vault.

## Shared edge ingress and secret-free declarative rules (`edgeVerify`)

Shared multi-tenant webhooks arrive at `https://webhook.api.jive.sh/<connector>`, where `<connector>` identifies the
connector package (for example, `github`, `slack`, or `stripe`). This path-based endpoint runs in `@jive-sh/edge`, a
Cloudflare Workers and D1 service built on `jive-abstract-backend-cloudflare` using **Alchemy** (`alchemy` +
`@alchemy.run/cloudflare`) and **`src/workers/*.ts`** Worker entrypoints (never `src/entrypoints/` or raw
`wrangler.jsonc`).

Jive's edge executes **zero arbitrary connector code** and holds **zero connector webhook secrets**. Instead, a
connector declares a pure-data `webhookIngress` descriptor validated by Effect Schema. When the connector builds,
`jive-abstract-connector` emits that descriptor into the package's published `package.json` under
`jive.connector.webhookIngress`.

A `webhookIngress` descriptor specifies five fields:

| Field | Required | What it declares |
| --- | --- | --- |
| `edgeVerify` | Yes | Generic **non-secret** edge anti-spam verification rule: `ip-allowlist-feed` (auto-refreshed by the Worker cron), `ip-allowlist-static`, `mtls-client-cert`, or `ed25519-public-key`. Holds zero symmetric HMAC secrets; org connectors verify provider HMAC signatures themselves. |
| `handshake` | No | Declarative rule for answering synchronous provider verification or ping challenges at the edge before queuing. |
| `routingKey` | Yes | Header name or JSON path used to extract the tenant identifier (such as an installation ID or workspace ID) that maps to an organization. |
| `deliveryId` | Yes | Header name or JSON path used to extract the provider's unique delivery identifier for deduplication. |
| `maxBodyBytes` | Yes | Maximum request body size in bytes that the edge accepts before rejecting the request. |

```json
{
  "jive": {
    "connector": {
      "webhookIngress": {
        "edgeVerify": {
          "kind": "ip-allowlist-feed",
          "url": "https://api.github.com/meta",
          "jsonPath": "hooks"
        },
        "routingKey": { "from": "json", "path": "installation.id" },
        "deliveryId": { "from": "header", "name": "x-github-delivery" },
        "maxBodyBytes": 5242880
      }
    }
  }
}
```

### Supported `edgeVerify` mechanisms

| `edgeVerify` kind | How the edge verifies incoming traffic (secret-free) | Examples |
| --- | --- | --- |
| `ip-allowlist-feed` | Matches the connecting client IP against provider CIDRs fetched from an official JSON feed and auto-refreshed on a schedule by the `@jive-sh/edge` Worker cron. | GitHub (`https://api.github.com/meta` `.hooks`), Stripe (`ips_webhooks.json`), Linear (`app.linear.ips.json`) |
| `ip-allowlist-static` | Matches the connecting client IP against a static list of provider IPv4/IPv6 CIDR ranges declared in the manifest. | Providers that publish fixed webhook egress IPs without a JSON feed |
| `mtls-client-cert` | Verifies the provider's mutual-TLS client certificate chain and expected subject/SAN at Cloudflare's edge. | Slack (`platform-tls-client.slack.com`) |
| `ed25519-public-key` | Verifies an asymmetric Ed25519 signature at the edge using the provider or app's public key (zero private/symmetric secret required). | Discord Interactions (per-app Ed25519 public key) |

### Provider rule examples

Because edge anti-spam verification, handshakes, and field extraction follow a small set of well-known patterns, one
secret-free declarative engine handles major providers without custom per-connector edge handlers or shared HMAC vaults:

| Provider | Secret-free edge gate (`edgeVerify`) | Org connector signature verification | Handshake (`handshake`) | Routing key (`routingKey`) | Delivery ID (`deliveryId`) |
| --- | --- | --- | --- | --- | --- |
| **GitHub App** | `ip-allowlist-feed` (`https://api.github.com/meta` `.hooks`, auto-refreshed by Worker cron) | Org connector verifies HMAC-SHA256 over raw body in `X-Hub-Signature-256` (`sha256=`) with its org-sealed secret (Jive-owned `jive-app` shared secret custody is an open follow-up) | None | JSON `installation.id` | Header `X-GitHub-Delivery` |
| **Slack Events API** | `mtls-client-cert` (`platform-tls-client.slack.com`) | Org connector verifies HMAC-SHA256 over `v0:<timestamp>:<body>` in `X-Slack-Signature` with `X-Slack-Request-Timestamp` | When `type == "url_verification"`, reply `200` with `{ "challenge": body.challenge }` | JSON `team_id` | JSON `event_id` |
| **Discord Interactions** | `ed25519-public-key` over `<timestamp><body>` in `X-Signature-Ed25519` with `X-Signature-Timestamp` | Asymmetric public-key verification (zero symmetric secret; optionally re-checked in org connector) | When `type == 1` (`PING`), reply `200` with `{ "type": 1 }` | JSON `guild_id` (or `application_id`) | JSON `id` |
| **Stripe Connect** | `ip-allowlist-feed` (`ips_webhooks.json`, auto-refreshed by Worker cron) | Org connector verifies HMAC-SHA256 over `<timestamp>.<body>` in `Stripe-Signature` (`t=...,v1=...`) | None | JSON `account` | JSON `id` |
| **Linear** | `ip-allowlist-feed` (`app.linear.ips.json`, auto-refreshed by Worker cron) or `ip-allowlist-static` | Org connector verifies HMAC-SHA256 over raw body in `Linear-Signature` | None | JSON `organizationId` | Header `Linear-Delivery` (or JSON `webhookId`) |
| **Standard Webhooks** | `ip-allowlist-feed` / `ip-allowlist-static` (or `mtls-client-cert` / `ed25519-public-key`) | Org connector verifies HMAC-SHA256 over `<webhook-id>.<webhook-timestamp>.<body>` in `webhook-signature` (`v1,`) | None | Connector-declared header or JSON path | Header `webhook-id` |

## Immutable organization addressing and durable outbox delivery

Every organization receives an immutable UUID when it is created, along with automatic DNS routing at
`https://<org-uuid>.org.jive.sh`. That address points to the organization's current Convex deployment without exposing
the underlying `.convex.site` hostname to outside systems or to edge routing tables.

On `@jive-sh/edge`, the D1 `webhook_routes` table maps each tenant routing key to an immutable organization address:

```text
(connector, routing_key) -> (org_uuid, connector_mount, connection_id)
```

`webhook_routes` never stores a mutable `.convex.site` URL. If an organization moves to a new Convex deployment, only
the `<org-uuid>.org.jive.sh` routing target updates; every installed webhook route and custom app URL continues to work
without re-registering anything on the outside system.

When a webhook arrives at `https://webhook.api.jive.sh/<connector>`, the edge enforces the body-size cap and non-secret
`edgeVerify` spam gate, extracts `routingKey` and `deliveryId`, and writes the raw delivery to a durable D1
`webhook_outbox` table **before** returning `202 Accepted` to the outside system. Persisting before acknowledging
ensures that brief organization deploys or transient network failures never drop events or cause providers to disable
the webhook endpoint.

A background delivery worker reads pending rows from `webhook_outbox` and forwards the raw provider headers and body
untouched to `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`. The organization's own connector then verifies
the provider's symmetric HMAC signature itself (using its org-sealed secret) before normalizing the payload into typed
`ResourceEvent` values. Failed deliveries retry with exponential backoff until the organization's connector acknowledges
receipt or the retry window expires.

```mermaid
sequenceDiagram
  participant Provider as Outside system (e.g. GitHub)
  participant Edge as webhook.api.jive.sh/{connector}
  participant Outbox as D1 webhook_outbox
  participant Org as {org-uuid}.org.jive.sh/connectors/{mount}/webhook
  participant WF as @jive-sh/workflow-platform

  Provider->>Edge: POST webhook (provider signature)
  Edge->>Edge: Load connector_ingress_rules, run secret-free edgeVerify spam gate / handshake
  Edge->>Edge: Extract routingKey + deliveryId, resolve webhook_routes
  Edge->>Outbox: Persist raw headers + body + target org_uuid and mount
  Edge-->>Provider: 202 Accepted

  loop Exponential backoff until acknowledged
    Outbox->>Org: POST untouched raw provider headers + body
    Org->>Org: Verify provider symmetric HMAC signature in connector events.receive (org-sealed secret)
    Org->>Org: Normalize payload into typed ResourceEvent
    Org->>WF: deliverResourceEvent(resourceEvent, deliveryId)
    WF->>WF: Atomic deduplication on deliveryId and start matching workflows
    WF-->>Org: Accepted
    Org-->>Outbox: 200 OK (mark delivered)
  end
```

In `custom-app` mode and `individual-account` per-repository webhook mode, the outside system skips `webhook.api.jive.sh`
and `webhook_outbox`, posting straight to `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`. The connector's
`events.receive` handler verifies the provider's HMAC signature directly against its org-sealed secret and then follows
the exact same `ResourceEvent` and `deliverResourceEvent` path.

## Connector manifest sync and public package index

The `@jive-sh/edge` service—built on `jive-abstract-backend-cloudflare` with **Alchemy** (`alchemy` +
`@alchemy.run/cloudflare`) and `src/workers/*.ts` entrypoints—also runs Jive's periodic Cloudflare Worker cron jobs,
replacing the earlier Convex cron indexer in `@jive-sh/server` ([Package index API](/packages/index-api/)). Each
scheduled pass performs three jobs:

1. **Publishes the public package catalog to `jive-sh/package-index`.** The worker writes the indexed catalog of Jive
   abstractions, resource providers, connectors, and workflows to the public `jive-sh/package-index` repository. Future
   revisions add package blocklists and third-party attestation files alongside the catalog. Daemons and CLIs poll
   those static files cheaply without querying a live Convex backend.
2. **Syncs `webhookIngress` descriptors into D1 `connector_ingress_rules`.** Whenever a connector publishes a new
   version containing `jive.connector.webhookIngress` in its `package.json`, the indexer validates the descriptor
   against the Effect Schema and updates `connector_ingress_rules` in D1. `webhook.api.jive.sh` reads those rules from
   D1 immediately, with no manual edge deploy required per connector release.
3. **Auto-refreshes `ip-allowlist-feed` CIDR tables.** For connectors whose `edgeVerify` rule uses `ip-allowlist-feed`
   (such as GitHub `https://api.github.com/meta` `.hooks`, Stripe `ips_webhooks.json`, and Linear `app.linear.ips.json`),
   the Worker cron refreshes the cached provider IP ranges automatically so the secret-free edge gate stays current.

## End-to-end resource provider event contract

Events travel through four package boundaries so workflow code stays decoupled from concrete vendors and connection
modes:

| Layer | Package | Responsibility |
| --- | --- | --- |
| Resource provider contract | `jive-abstract-resource-provider` | Resource providers declare typed `events` alongside their resource types and operations (for example, `git-host` declares repository and pull request events). |
| Connector implementation | `jive-abstract-connector` | Connectors declare pure-data `webhookIngress` (with non-secret `edgeVerify` rules) and implement `events.receive` (verifying provider symmetric HMAC signatures with org-sealed secrets) and optional `events.poll` (for `individual-account` conditional-ETag polling). Both emit typed `ResourceEvent` values matching the provider's event schemas. |
| Organization wiring | `jive-abstract-organization` | Exposes `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`, routes incoming requests to the mounted connector's `events.receive`, and forwards emitted `ResourceEvent` values to wired workflows using generic routing with zero provider-specific code. |
| Workflow engine | `@jive-sh/workflow-platform` | Accepts events through `deliverResourceEvent`, performs atomic deduplication keyed by the event's delivery ID so retries never trigger duplicate runs, and starts or advances matching workflow start events. |

Because every connector normalizes provider payloads into `ResourceEvent` records defined by its
`jive-resource-provider-*` package, workflow definitions depend **only on resource providers**, never on a specific
connector or connection mode. Switching an organization from `individual-account` polling to `jive-app` or
`custom-app` webhooks—or replacing one `git-host` connector with another—requires no changes to any workflow definition.
