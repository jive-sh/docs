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
there should be no connector related data in the main jive convex server." The [deployment notes](#what-runs-differently-today)
distinguish older installations from organizations that host their own connectors.

Installing a connector needs a git-host account that can write to the organization’s own repository, the one its server deploys from. Installation commits the dependency through the account pinned to that repository.

The following diagram illustrates the proposed DigitalOcean connection flow.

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

Older installations use [connectors in Jive's main server](https://github.com/jive-sh/server/blob/f579dd30b7d4d28bba4fe41ed94eac0a0d74f810/convex/convex.config.ts#L45-L47)
and its [OAuth callback](https://github.com/jive-sh/server/blob/f579dd30b7d4d28bba4fe41ed94eac0a0d74f810/convex/http.ts#L93-L100).
The organization template also supports [installing dependencies](https://github.com/jive-sh/jive-abstract-organization/blob/c7801bd7fb107188b0bb54179224defb56716a52/src/template/src/convex/dependencies.ts#L6-L17)
and [listing connectors](https://github.com/jive-sh/jive-abstract-organization/blob/c7801bd7fb107188b0bb54179224defb56716a52/src/template/src/convex/connectors.ts#L6-L13)
on the organization's own server. The commands you can use depend on which features your organization has deployed.

## Manage connectors from the CLI

In the [CLI v2 preview](/cli/#manage-connectors-and-use-named-resources), members can run
`jive org acme connector list` to see the names of installed connectors. The list comes from
`connectors:groups` and includes connectors with no connected accounts.

Only a current organization owner can request a change. The managed deployment must report version 1 support
for `Install` or `Uninstall` on both `dependencies:connectorIndex` and `dependencies:changeConnector`.
Support for one operation does not imply support for the other.

Before you run `jive org acme connector install <connector>`, select exactly one Git host account for the
organization's source repository. In the app, open **Connectors**, then the Git host connector.
Select the account. Choose the repository under **Use this account for** and confirm with **Use this account**.
This choice is shared across the repository. It applies to CI jobs that use this setting. It grants no permissions.
In the preview template, neither signing in nor installing a connector selects or replaces the account,
even if only one is connected.

The selected connection must have repositories enabled. The account must be able to push to the source repository.
The organization's server must already have separate `read` and `write-source` grants for
`organization-server:dependencies` through that connection. Both grants must specify the repository's permanent ID.
The connector must support `sourceWriteAccessVersion: 1`.
It verifies the account, the repository and owner IDs, and the current commit on the default branch, `main`.

- **Install.** Press Tab after `jive org acme connector install` to see names of available connectors.
  The organization verifies each release against npm. If the list includes `github`, use
  `jive org acme connector install github` for `jive-connector-github`. The standard template
  already includes GitHub. In a terminal, each offered resource type starts unchecked. Enter one or more
  numbers separated by spaces. A blank answer cancels installation. Repeated or invalid numbers also cancel it.
- **Uninstall.** Use `jive org acme connector uninstall <mount>` with the exact name from `connector list`.
  The standard template leaves removal disabled. A deployment must verify that the connector has no connections,
  bindings, grants, stored data or dependents and keep it unused through deployment. Jive also refuses to remove
  the connector that writes to the repository or to remove a connector from a repository with a tracked lockfile.

Success means the organization's server committed the change to its repository. Its pipeline still has to
deploy the change. If the result is uncertain, check the repository and deployment before trying again.

Installation records the requested types. It enables no resources, grants no permissions and connects no account.
Connecting an account still requires consent on the outside system. See
[Git host connections](/resources/providers/#git-host-connections) for the organization's SSH key and the
connection's Git author.

## Connecting from the CLI, through the extension

Chrome starts `jive-native-host` to relay the extension's messages to `jive-daemon` on
`~/.jive/jive-daemon.sock`. The daemon uses the machine's [personal session](/server/sessions/). The
extension can request sign-in without holding the session itself. The daemon registers the native host with
Chrome and Chromium on macOS and Linux
([native messaging protocol](https://github.com/jive-sh/jive/blob/6a7edbdd19e04e827f8da14dd75cd2764f5526f8/src/modules/extension-daemon/protocol.ts)).

For npm passkey setup, `jive npm-passkey --repository team/site` uses the registered repository to select
its organization's passkey. Follow the browser prompts to add a security key on npm. This command doesn't
install a connector or change Git access.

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

The access token stops working after an hour and nothing refreshes it yet, so that secret is scaffolding. In the proposed flow,
the organization's server keeps the refresh token and renews the access token.

## Open questions

- **Who builds `src/connect/` code for a system with no browser flow** (one that only shows a token on a settings
  page)?
  **Proposed:** the frontend code opens that settings page and reads the token the system displays. A person still
  never copies or pastes anything.
- **How the extension loads a provider's frontend code.** **Proposed:** the extension bundles the frontend code of
  every connector in Jive's package index, and a new release ships whenever one is added. Chrome's Manifest V3
  "extensions now need to bundle all code they are using inside the extension itself"
  ([Chrome docs](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)).
