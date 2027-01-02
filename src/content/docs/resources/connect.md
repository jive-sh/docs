---
title: Connecting an account
description: How an organization adds a connector and connects its account on an outside system, and where the credential is kept.
---

Before Jive can act on an outside system, an organization adds a connector for that system and connects an account on
it once. The person does only what the outside system requires of a human: approving on that system's own page. The
credential goes from the system straight to the organization's own server, and never through the app or Jive's main
server.

## How an organization adds a connector

**Current account flow.** The organization installs connectors as dependencies. They run on its Convex server
and keep connection records and sealed tokens there. The app reads the organization's server directly.
The central server maintains user identities, organization membership, server addresses and the
[public package index](/packages/index-api/). See [What runs differently today](#what-runs-differently-today)
for the remaining legacy paths.

**Decided** (Alex, 2026-12-02): "connectors belong to organizations and are installed in that organization's convex.
there should be no connector related data in the main jive convex server."

**Decided, not built** (recorded 2027-01-01 in
[jive-sh/jive-abstract-connector#30](https://github.com/jive-sh/jive-abstract-connector/issues/30)). The
[private Worker design](/resources/providers/#connector-runtime-private-cloudflare-workers-behind-a-connector-gateway)
moves external connectors behind a Gateway, and authorization stays in organization code. A connector will store only
sealed credentials and bounded connection metadata, with no general-purpose database, cache or timers. For multi-step
sign-in, the [generated client](https://github.com/jive-sh/jive-abstract-organization/issues/85) will pass a short-lived
`continuationToken` back on each poll, so no table of pending sign-ins is needed. The
[package indexer](https://github.com/jive-sh/edge/issues/2) will deploy each new connector release. Until then,
existing device flows keep their polling records on the organization's server. An organization-local connector stays
a Convex component. None is offered now that `jive-connector-workpool-convex` is retired
([jive-sh/workflow-platform#42](https://github.com/jive-sh/workflow-platform/issues/42)).

Installing a connector needs a git-host account that can write to the organization’s own repository, the one its server deploys from. Installation commits the dependency through the account pinned to that repository.

Here a person adds DigitalOcean as their organization's Compute connector:

```mermaid
sequenceDiagram
  actor You
  participant App as Jive app
  participant Jive as Jive main server
  participant Org as Organization's server (Convex)
  participant Repo as Organization repo + pipeline
  participant DO as DigitalOcean
  You->>App: + Add connector, Kind Compute
  App->>Jive: package index (connector kinds and connectors)
  Jive-->>App: jive-resource-provider-compute, jive-connector-digitalocean
  App->>Jive: connector details for DigitalOcean
  Jive-->>App: identity: name DigitalOcean, input region (choice), steps oauth-pkce → done
  App-->>You: form with Region picker and Connect
  You->>App: Region nyc2, Connect
  App->>Jive: token for the organization
  Jive-->>App: short-lived token (account, organization, role)
  App->>Org: add connector DigitalOcean (token)
  Org->>Repo: commit the dependency, through its git-host connector
  Repo->>Org: pipeline deploys the server with the DigitalOcean component
  App->>Org: start sign-in (region nyc2)
  Org->>Org: make a one-time secret (PKCE) and state, keep them
  Org-->>App: DigitalOcean approve link
  App->>DO: open the approve page in your browser
  You->>DO: Approve
  DO->>Org: redirect to /connectors/oauth/callback with code and state
  Org->>DO: swap code + one-time secret for tokens
  DO-->>Org: access and refresh tokens
  Org->>Org: seal the tokens in the connector's tables
  Org-->>App: connected (live update)
  App-->>You: Compute → DigitalOcean ✓
```

1. **Pick a kind and a connector.** The app reads Jive's package index. A connector kind is a resource provider
   package extending `jive-abstract-resource-provider`, such as `jive-resource-provider-compute`, and a connector
   implements one, such as `jive-connector-digitalocean`.
2. **Show the connector's form.** The app asks Jive's main server for the connector's details: its identity, read
   from the connector's npm package. An identity
   ([`ConnectorIdentity`](https://github.com/jive-sh/jive-abstract-connector/blob/b2382cf1347af347218f77b93e5bdedaed8a6d6c/src/internal/public/declaration.ts#L16-L26))
   names the system, the inputs a person fills in and the sign-in steps. DigitalOcean's
   ([identity.ts](https://github.com/jive-sh/jive-connector-digitalocean/blob/05a1109f8b634ea1017ff7e7e0afa147b7732b8d/src/identity.ts#L9-L16))
   has one input, `region`, a choice of regions, and the steps `oauth-pkce` then `done`. So the app draws a Region
   picker and a Connect button. No connector code runs in the app.
3. **Get a token for the organization.** Jive's main server gives the app a short-lived token naming the account,
   the organization and the account's role in it. The organization's server decides every permission from that
   token. **Proposed:** Jive signs the token with its own key and publishes the public key, which the organization's
   server trusts.
4. **Add the dependency.** The organization's server commits the connector to the organization's repository as a
   dependency, through its own git-host connector. The repository's pipeline then deploys the server with the
   connector's Convex component. An organization with no git-host connector yet gets the commit through the path that
   created its repository.
5. **Start the sign-in.** The app sends the inputs (region `nyc2`) to the organization's server. The server makes a
   one-time secret (the PKCE verifier) and a state value, keeps both, and answers with DigitalOcean's approve link.
   The link is built from the connector's OAuth values
   ([oauth.ts](https://github.com/jive-sh/jive-connector-digitalocean/blob/05a1109f8b634ea1017ff7e7e0afa147b7732b8d/src/oauth.ts#L11-L16)):
   DigitalOcean's authorization page, the connector's public client ID and the scopes the connection needs.
6. **Approve.** The person approves on DigitalOcean's page in their browser. DigitalOcean redirects to the
   organization's server at
   [`/connectors/oauth/callback`](https://github.com/jive-sh/jive-abstract-connector/blob/b2382cf1347af347218f77b93e5bdedaed8a6d6c/src/internal/public/declaration.ts#L58)
   with a code and the state. The server matches the state, swaps the code and the one-time secret for an access
   token and a refresh token, and seals both in the connector's tables.
7. **Connected.** The app follows the organization's server live, so it shows Compute → DigitalOcean ✓ as soon as the
   connection is stored.

**Adding a connector waits for a commit and a deploy** of the organization's server. Installing the common connectors
in every organization's server ahead of time, unconnected until the organization signs in, would remove that wait.
That is a later optimization, not part of this design (Alex, 2026-12-03: "there may be ways to preload certain
connector components into all org's servers ahead of time to make things snappy but that's a future optimization").

### Connection modes and event delivery

**Decided** (recorded 2026-12-30 in [jive-sh/docs#7](https://github.com/jive-sh/docs/issues/7) and
[jive-sh/jive-connector-github#8](https://github.com/jive-sh/jive-connector-github/issues/8)).
The modes differ in who registers the app, holds its webhook signing secret and receives incoming events.

- **`individual-account`** — personal OAuth sign-in with zero Jive edge traffic; mimics event listening through
  programmatic per-repository webhooks on admin repositories and conditional-ETag Events API polling on non-admin
  repositories.
- **`custom-app`** — the organization's own app; its webhook signing secret stays sealed in the organization's own
  Convex connector and the outside system posts directly to
  `https://<org-uuid>.org.jive.sh/connectors/<mount>/webhook`.
- **`jive-app`** — Jive operates a shared app. The shared endpoint at `https://webhook.api.jive.sh/<connector>`
  applies secret-free `edgeVerify` checks. These checks filter traffic without proving the sender's identity.
  The [Gateway proposal](https://github.com/jive-sh/jive-abstract-connector/issues/31) would move signature
  verification from the organization to a private Worker. The order of verification and queuing remains open.

See [Webhooks](/resources/webhooks/) for the full key custody model, declarative edge ingress rules, durable outbox
delivery, and resource-provider event contract.

### What runs differently today

- **Organization servers run connectors (`jive-abstract-organization` 0.33.0+).** An organization server installs its
  connectors as npm dependencies, runs connector device sign-in directly on its own Convex deployment (`startSignIn` /
  `pollSignIn`), and stores the organization's P-256 passkeys and Ed25519 SSH key (`keys:*`). Today it also ships
  `dependencies:add` (`app/dependencies`) to commit new connectors to its repository, along with provider-specific CI
  routes and workflow runtime modules; under the 2026-12-26 boundary decision, those modules are **legacy deviations
  being removed** so `jive-abstract-organization` owns only generic wiring between connectors, workflows, and
  repositories ([Organization boundary](/resources/providers/#organization-boundary-current-implementation-vs-target)).
- **Jive's main server still keeps legacy connector mounts during transition**
  ([convex.config.ts](https://github.com/jive-sh/server/blob/a7c86e98242c6b05c1c0b8a44495a7e195ed581f/convex/convex.config.ts)) for older provisioning and
  credential paths, migrated to the current `jive-connector-<system>` packages. Central-server organization passkey
  APIs (`signingPasskey`, `accountKeys.orgKeychain`, and `POST /org-passkey/npm`) have been retired
  ([jive-sh/server#7](https://github.com/jive-sh/server/pull/7)).
- **Connector details from the package index aren't built.** Jive's main server doesn't yet serve an uninstalled
  connector's identity metadata from its npm package. Planned.

## Organization passkey setup (v1)

**Built** (`jive-abstract-organization` 0.33.0+, `jive-connector-npm` 0.3.0+, `jive-sh/app` 0.11.0+). When an outside
system such as npm guards sensitive writes behind WebAuthn two-factor authentication, the organization owns its own
signing passkey and registers it on the provider once.

- **Keys live on each organization's own Convex server.** `jive-abstract-organization@0.33.0` stores the organization's
  P-256 passkey root key, per-`rpId` passkey records, and Ed25519 SSH key sealed under `CONNECTION_KEY` (`keys:*`).
  People, the Jive app, and `jive-daemon` authenticate with synced organization sessions (`jive_org_…`,
  `jive-abstract-organization` `0.83.0+`); scoped compute workers authenticate with compute worker sessions
  (`jive_org_compute.`, replacing `workerOf`, removed in `0.83.0`). Central-server `signingPasskey`, `accountKeys.orgKeychain`, and `POST /org-passkey/npm` are retired
  ([jive-sh/server#7](https://github.com/jive-sh/server/pull/7)).
- **A connector signs only for the sites it declares** (`jive-abstract-organization` 0.36.0+). A connector's identity
  lists its sites in `passkeySites`, such as `www.npmjs.com` for npm. On each deploy the organization's server gives each
  of those connectors a random key of its own. It then signs only for the sites the key's connector declares, and only
  bytes that name the same site.
- **Deep links + native OS Passkey Provider (no browser extension or WebView).** Browser extension page-flow automation
  ([jive-sh/jive-abstract-connector#3](https://github.com/jive-sh/jive-abstract-connector/issues/3),
  [jive-sh/extension#1](https://github.com/jive-sh/extension/issues/1)) and an embedded WebView were dropped for v1.
  The manual "Approve on npm" / 5-minute 2FA skip UI is also retired
  ([jive-sh/app#13](https://github.com/jive-sh/app/pull/13)). Instead, v1 standardizes on a validated HTTPS deep link to
  the provider's 2FA page, concise setup instructions, and the Jive app acting as a native OS Passkey Provider (Android
  14+ `CredentialProviderService`, iOS 17+ and macOS 14+ `ASCredentialProviderViewController`).
- **Blocking Step 1 prerequisite and session readiness.** On native runtimes, the Jive app (`0.11.0+`) checks the live
  OS passkey provider state (`CredentialManager.isEnabledCredentialProviderService` on Android;
  `ASCredentialIdentityStore` on iOS and macOS) and gates the connector's 2FA deep link behind a one-tap Settings
  button until Jive is enabled. Each native session reports `passkeyProviderEnabled` to `@jive-sh/server` so desktop and
  mobile web (`jive.sh`) reactively detect whether at least one of the user's devices has Jive enabled—allowing
  same-device or cross-device WebAuthn QR passkey registration without localhost probes or Universal Link hacks
  ([Sessions](/server/sessions/#native-passkey-provider-readiness)).
- **Verification** (`jive-connector-npm` 0.5.0+). An owner completes the step with `connectors:completeSetupStep`, and
  the connector asks its own system for proof first. npm puts its security-key page in front of a package's list of
  trusted publishers, so the connector has the organization's passkey answer that page. The step is done once npm
  approves, and nothing changes at npm. Until then the account's status is `SetupIncomplete`.

## Connecting Maple

**Built** ([`jive-connector-maple`](https://github.com/jive-sh/jive-connector-maple/tree/e6bfd2df3d943be22dbddb4836048d2298470842)
`0.4.2`, [`jive-resource-provider-observability`](https://github.com/jive-sh/jive-resource-provider-observability/tree/fb08fb44eab1adee67717262ac5ea80399f6fc53)
`0.3.1`). `jive-connector-maple` connects an organization to [Maple](https://maple.dev) for `observability.metric`,
`observability.monitor`, `observability.log`, and `observability.dashboard` resources using one-tap browser device
sign-in ([`identity.ts`](https://github.com/jive-sh/jive-connector-maple/blob/e6bfd2df3d943be22dbddb4836048d2298470842/src/identity.ts),
[`deviceSignIn.ts`](https://github.com/jive-sh/jive-connector-maple/blob/e6bfd2df3d943be22dbddb4836048d2298470842/src/component/deviceSignIn.ts)).

1. **Declare the connector in the organization repository.** Add `jive-connector-maple` and
   `jive-resource-provider-observability` to `package.json`, declare `maple` with `mapleIdentity` in `src/index.ts`,
   and deploy the organization server ([Observability and telemetry](/organizations/#observability-and-telemetry)).
2. **Connect with device sign-in.** Run `jive org <org> connect maple` as an organization owner (or connect in the Jive
   app), optionally naming the resource types to enable:

   ```sh
   jive org <org> connect maple \
     --resource observability.metric \
     --resource observability.monitor \
     --resource observability.log \
     --resource observability.dashboard
   ```

   Jive prints the Maple verification URL and user code and polls until you approve in the browser. Before sealing the
   connection, the connector checks `GET /api/auth/session` and refuses namespace-limited custom roles or accounts
   missing permissions for any requested resource type. When `observability.metric` or `observability.log` is requested,
   the connector automatically creates one reusable managed OTLP token source (`allowed_signals: ["metrics", "logs"]`)
   and seals both the CLI API key and the source secret inside the organization's Convex component under
   `CONNECTION_KEY`.

### Regions (US and EU)

`jive-connector-maple` supports both Maple regions ([`regions.ts`](https://github.com/jive-sh/jive-connector-maple/blob/e6bfd2df3d943be22dbddb4836048d2298470842/src/regions.ts)):

| Region | API host | Dashboard origin | OTLP ingest host |
| --- | --- | --- | --- |
| `us` (default) | `https://api.maple.dev` | `https://app.maple.dev` | `https://ingest.maple.dev` |
| `eu` | `https://api.eu.maple.dev` | `https://app.eu.maple.dev` | `https://ingest.eu.maple.dev` |

To target EU hosts, set `componentEnv: { MAPLE_REGION: "eu" }` on the `maple` connector in `src/index.ts` (or set
`MAPLE_REGION="eu"` on the component; at the component API level, `deviceSignIn.start` also accepts
`inputs: { region: "eu" }`). The selected region is sealed alongside the connection credentials so all subsequent API,
OTLP ingest, and disconnect calls use the same regional hosts.

### Required Maple permissions and account status

| Resource type | Required Maple permissions |
| --- | --- |
| `observability.metric` | `telemetry:read`, `sources:manage` |
| `observability.monitor` | `telemetry:read`, `alerts:manage` |
| `observability.log` | `telemetry:read`, `sources:manage` |
| `observability.dashboard` | `telemetry:read`, `dashboards:edit` |

An HTTP 401 response on a Maple API-key call marks the connection `SignInExpired`, cleared by signing in again. An HTTP
401 from OTLP ingest (the managed source secret), an HTTP 403 missing scope, rate limits, outages, and timeouts leave
the connection status unchanged.

Once connected, query and manage observability resources through the CLI—for example:

```sh
jive org <org> on observability.metric list --namespace cicd
jive org <org> on observability.monitor list --namespace prod
jive org <org> on observability.log query --id prod/api-gateway --from <ms> --to <ms>
jive org <org> on observability.dashboard list --namespace cicd
```

See [Observability (Maple)](/resources/providers/#observability-maple) for resource ID formats, operations, and limits.

## Account status

**Built** (`jive-abstract-connector` 0.14.0+). Each connected account has a status, which `connectors:groups` returns and
the app shows under its connector:

| Status | The app shows | When |
| --- | --- | --- |
| `Connected` | Connected | The sign-in works and every setup step is done. |
| `SetupIncomplete` | Setup incomplete | A step a person takes at the outside system isn't done. |
| `SignInExpired` | Sign-in expired | The outside system said the sign-in is no longer valid. A new sign-in clears it. |

A connector learns that a sign-in expired from the calls it makes anyway, and each one's README names the answers that
count. A missing permission, a rate limit, an outage or a timeout never does. Nothing asks an outside system on a
schedule, so an unused account keeps its last status.

## Browser extension (dropped for v1; marked for deletion)

**Dropped for v1; `jive-sh/extension` is marked for deletion**
([jive-sh/jive-abstract-connector#3](https://github.com/jive-sh/jive-abstract-connector/issues/3),
[jive-sh/extension#1](https://github.com/jive-sh/extension/issues/1)). Earlier designs proposed a browser extension that
would run connector-supplied `src/connect/` page flows in the person's desktop browser and intercept WebAuthn calls via
`jive-daemon`. That page-flow automation approach was dropped for v1 in favor of the deep-link and native OS Passkey
Provider flow above, which works across mobile and desktop without requiring a browser extension.

### Legacy remnants

**Removed:** `jive-native-host` was removed from `@jive-sh/jive` in
[0.35.0](https://github.com/jive-sh/jive/commit/ad125ecc461ca9f4c4a0b958ce7d47f3d88590b2), and `jive-daemon` cleans up
any leftover Chrome native-messaging manifest. The `jive-sh/extension` repository no longer exists.

## An OAuth sign-in as the credential

**Decided** (Alex, 2026-11-19): "long term jive will have an extension which obtains credentials for an individual and
the saves those credentials. seeing the token creation process versus the oauth session obtaining process an oauth
session req with one click is probably easier to automate. then the daemon grabs the session cookie or wrangler json
and passes it to jive's backend." *(Browser extension automation was subsequently dropped for v1 and `jive-sh/extension`
is marked for deletion; OAuth and device-grant sign-in remain the credential model.)*

Where an outside system offers OAuth, the frontend code gets the credential from the system's own sign-in, not by
creating an API token:

- **Creating a token takes choices; approving a sign-in takes one click.** Cloudflare's API token page asks for a
  template, extra permissions the template lacks (D1, for a Worker that uses one) and the account. Cloudflare's OAuth
  approval page asks only for a yes.
- **The credential is refreshable.** An OAuth sign-in yields a short-lived access token and a refresh token. That
  matches the `Credential` shape on [Connectors](/resources/providers/): `blob` holds both tokens,
  `expiresAt` is the access token's expiry, and `refreshable` is true. The organization's server renews it with
  `connection.refresh`, and a pipeline gets a fresh access token from that server instead of a long-lived secret.
- **The device grant moves consent to any device.** With the OAuth 2.0 device authorization grant
  ([RFC 8628](https://datatracker.ietf.org/doc/html/rfc8628)), the machine that needs the credential shows a page and
  a code, and the person approves on whichever device they have: their laptop, or their phone while the laptop is
  off. Nothing needs a browser on the machine itself or a callback to its `localhost`.

**Tried by hand** (2026-11-19), as a proof of concept with Cloudflare:

1. On a cloud machine with no browser, `wrangler login --device` (Wrangler 4.151.2) printed
   `https://dash.cloudflare.com/oauth2/device/verify` and an eight-character code.
2. Alex opened the page on his own computer, entered the code, and approved for the Jive account.
3. Wrangler saved an access token, a refresh token and the access token's expiry (one hour later) in
   `~/.config/.wrangler/config/default.toml`.
4. The access token, stored as `jive-sh/skill-sync-service`'s `CLOUDFLARE_API_TOKEN` repository secret, deployed that
   Worker through its pipeline.

The access token stops working after an hour and nothing refreshes it yet, so that secret is scaffolding. In the
design above, the daemon hands the whole sign-in to `connections:connect`, the organization's server keeps the refresh token, and
`connection.refresh` keeps the access token current. Not built.

## Open items

- **npm's page behind Cloudflare.** Completing npm's setup step needs Convex's `fetch()` to read npm's security-key page.
  Whether Cloudflare lets it through hasn't been checked against npm itself
  ([jive-sh/jive-connector-npm#5](https://github.com/jive-sh/jive-connector-npm/issues/5)).
- **Pre-rename connector cleanup.** All 14 legacy `jive-connector-<kind>-<vendor>` and `jive-abstract-connector-<kind>`
  packages have zero active code dependents (3 legacy GitHub repositories deleted); npm unpublish is tracked in
  [jive-sh/jive-abstract-connector#1](https://github.com/jive-sh/jive-abstract-connector/issues/1).
