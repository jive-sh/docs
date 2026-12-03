---
title: Connecting an account
description: How an organization adds a connector and connects its account on an outside system, and where the credential is kept.
---

Before Jive can act on an outside system, an organization adds a connector for that system and connects an account on
it once. The person does only what the outside system requires of a human: approving on that system's own page. The
credential goes from the system straight to the organization's own server, and never through the app or Jive's main
server.

## How an organization adds a connector

Connectors and workflows are dependencies of an organization: they are listed in the organization's repository and run
in the organization's own Convex server. Each connector keeps its connections and sealed tokens in its own tables
there. Jive's main server (`@jive-sh/server`) keeps accounts, sessions, organizations with their members and roles,
where each organization's server is, and the public [package index](/packages/index-api/). It never queries an
organization's server; the app reads and writes the organization's server directly.

**Decided** (Alex, 2026-12-02): "connectors belong to organizations and are installed in that organization's convex.
there should be no connector related data in the main jive convex server." This design is being built now.
[What runs differently today](#what-runs-differently-today) lists what doesn't work this way yet.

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
  Jive-->>App: jive-abstract-connector-compute, jive-connector-compute-digitalocean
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

1. **Pick a kind and a connector.** The app reads Jive's package index. A connector kind is a provider abstract,
   such as `jive-abstract-connector-compute`, and a connector implements one, such as
   `jive-connector-compute-digitalocean`.
2. **Show the connector's form.** The app asks Jive's main server for the connector's details: its identity, read
   from the connector's npm package. An identity
   ([`ConnectorIdentity`](https://github.com/jive-sh/jive-abstract-connector/blob/b2382cf1347af347218f77b93e5bdedaed8a6d6c/src/internal/public/declaration.ts#L16-L26))
   names the system, the inputs a person fills in and the sign-in steps. DigitalOcean's
   ([identity.ts](https://github.com/jive-sh/jive-connector-compute-digitalocean/blob/bbb7caa47d12d4e508a238f8215417b247f00e18/src/identity.ts#L11-L14))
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
   ([oauth.ts](https://github.com/jive-sh/jive-connector-compute-digitalocean/blob/bbb7caa47d12d4e508a238f8215417b247f00e18/src/oauth.ts#L10-L20)):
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

### What runs differently today

- **The connectors are still installed in Jive's main server**
  ([convex.config.ts](https://github.com/jive-sh/server/blob/f579dd30b7d4d28bba4fe41ed94eac0a0d74f810/convex/convex.config.ts#L45-L47),
  DigitalOcean's among them), and its own HTTP route takes the OAuth callback
  ([http.ts](https://github.com/jive-sh/server/blob/f579dd30b7d4d28bba4fe41ed94eac0a0d74f810/convex/http.ts#L93-L100)).
  So Jive's main server plays the organization's server's part in the diagram: it starts the sign-in, keeps the
  one-time secret and state, swaps the code and seals the tokens.
- **Committing the dependency to the organization's repository isn't built.** The connectors an organization can
  connect are the ones Jive's main server installs.
- **Connector details aren't built.** Jive's main server doesn't yet serve an uninstalled connector's identity from
  its npm package. Planned.

## Connecting from the CLI, through the extension

**Decided** (Alex, 2026-11-04): "The frontend code gets invoked by some jive extension to navigate someone to the right
screens in order to generate the credential blob, then the credential blob is handed from that code to the extension
which hands it to the daemon which hands it to jive. This implies jive has some connect API as well as an accompanying
CLI command." Not built. Since the 2026-12-02 design, the credential goes to the organization's own server, as in the
app's flow above.

```mermaid
sequenceDiagram
  participant CLI as jive connect
  participant D as Jive daemon
  participant X as Jive extension
  participant F as provider's frontend code
  participant S as organization's server
  participant C as provider's Convex component
  CLI->>D: connect package-registry
  D->>X: open the connect flow for the org's implementation (npm)
  X->>F: run it in the person's browser
  F-->>X: credential { blob, expiresAt, refreshable }
  X->>D: credential
  D->>S: connections:connect(organization token, providerKind, credential)
  S->>C: connection.connect(credential)
  C-->>S: connected { account }
  S-->>D: connected
  D-->>CLI: connected as <account>
```

1. **`jive connect <provider kind>`** (**Proposed** name). The CLI asks the daemon, which holds the machine's
   session. The provider kind completes from the providers of the organization’s connectors, as for `provision`.
2. **The daemon to the extension.** The daemon tells the extension which implementation the organization configured.
3. **The extension runs the provider's frontend code** (`src/connect/` in the implementation, **Proposed**) in the
   person's own browser, where they are already signed in to the outside system. It opens the system's own pages, in
   order, until the system issues a credential.
4. **To the organization's server.** The credential goes extension → daemon → `connections:connect` on the
   organization's server (**Proposed** name), with a short-lived token for the organization from Jive's main server,
   as in the app's flow. It never passes through the CLI or Jive's main server.
5. **The organization's server checks it** with the component's `connection.connect`, then the component stores it
   sealed in its own tables. From then on, the component uses it for every call it gets.
6. **Refresh.** Before a refreshable credential expires, the organization's server calls `connection.refresh` and
   stores the new one. A credential that can't be refreshed shows as expiring, and the person runs `jive connect`
   again.

### What exists today

**Built:** the daemon side, in jive 0.8.0 and later. The extension's daemon is `jive-daemon`, the one daemon
`@jive-sh/jive` installs. Chrome starts jive's `jive-native-host` command, which relays the extension's messages to the daemon's
socket, `~/.jive/jive-daemon.sock`; at each start the daemon registers that host with Chrome and Chromium on macOS and
Linux (not yet on Windows). The extension never holds a session: it asks the daemon, which uses the session
`jive login` keeps, and can start a sign-in for it
([protocol.ts](https://github.com/jive-sh/jive/blob/fc7ac076f46e489f4028186b4ce8053e332622d9/src/modules/extension-daemon/protocol.ts)).

**Built, unpublished:** `@jive-sh/extension` exists on Alex's machine as a proof of concept, with no GitHub repository
and no release.

The protocol carries an npm credential only, and nothing accepts it yet: until something does, the daemon answers the extension that it isn't ready, so the extension stops before it changes anything on npm. So steps 2
to 4 exist for npm in prototype form, and steps 1, 5 and 6 don't exist.

## An OAuth sign-in as the credential

**Decided** (Alex, 2026-11-19): "long term jive will have an extension which obtains credentials for an individual and
the saves those credentials. seeing the token creation process versus the oauth session obtaining process an oauth
session req with one click is probably easier to automate. then the daemon grabs the session cookie or wrangler json
and passes it to jive's backend."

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

## Open questions

- **Who builds `src/connect/` code for a system with no browser flow** (one that only shows a token on a settings
  page)?
  **Proposed:** the frontend code opens that settings page and reads the token the system displays. A person still
  never copies or pastes anything.
- **How the extension loads a provider's frontend code.** **Proposed:** the extension bundles the frontend code of
  every connector in Jive's package index, and a new release ships whenever one is added. Chrome's Manifest V3
  "extensions now need to bundle all code they are using inside the extension itself"
  ([Chrome docs](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)).
