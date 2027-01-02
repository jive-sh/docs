---
title: CLI
description: The jive command, what it has today and what is decided for it.
---

`jive` (npm package `@jive-sh/jive`) is how people, CI jobs and agents talk to Jive. It signs a machine in, sets up a
workspace of independent repositories so each one fetches, pushes and signs its commits with the key of the Jive
organization that owns it, creates and loads packages, and connects accounts and runs resource actions on an
organization's server.

```sh
bun add -g @jive-sh/jive
```

Installing registers `jive-daemon` to start at login (a LaunchAgent on macOS, a `systemctl --user` unit on Linux, a
scheduled task on Windows). On Linux the installer also turns on `loginctl enable-linger`, so the daemon starts at
boot. The daemon writes its log to `~/.jive/logs/<daemon-id>.log`.

A first session: sign in, see your organizations, set up the workspace you are in, and load a repository into it.

```sh
jive user login
jive user whoami
jive org studio connectors
jive init
jive pkg load acme widget
jive pkg on acme widget git -- status --short
```

Here the Jive organization `studio` declares the GitHub organization `acme` as a `git-host` organization, so the
`acme/widget` checkout fetches, pushes and signs with `studio`'s key
([Organization SSH keys](#organization-ssh-keys-and-signing)).

This guide covers [`@jive-sh/jive` 0.50.0](https://github.com/jive-sh/jive/actions/runs/53237638712/job/164867244526),
built from [`b069af6`](https://github.com/jive-sh/jive/tree/b069af687882428af8a1bcc6ece03e3e358afb16). Run `jive --version` to check your installation.

## API-to-CLI parity

**Decided** (the approved v2 command tree, recorded in [jive-sh/jive#8](https://github.com/jive-sh/jive/issues/8)): every capability an
organization's server or `@jive-sh/server` exposes gets a `jive` command, so people, CI jobs and agents use the CLI
instead of hand-written `curl` calls or raw HTTP. The CLI does not hard-code connectors or resource providers: `jive org
<organization> on` and `connect` read the organization's installed connectors, their resource types, actions and typed
inputs from that organization's server at run time, so a new resource provider needs no new `jive` release.

Still to reach parity: organization settings, memberships, and spending limits or budgets have no commands yet.

## Command tree

Three groups hold most commands: `jive pkg` works with packages in a workspace, `jive user` with this machine's
session, and `jive org` with your organizations. In `pkg` commands, `<owner>` is a GitHub user or organization. In
`org` commands, `<organization>` is a Jive organization `jive user whoami` lists. Each command name links to its
source at 0.50.0.

- `jive` — global flags from [`jive-abstract-library`'s `Cli`](https://github.com/jive-sh/jive-abstract-library/blob/af8a3498bc9f76607fb56292c986c73c5db4c6e9/src/internal/public/cli/parse.ts#L11-L15)
  - `--help`, `-h` — help for the current command
  - `--version` — print the version
  - `--setup-completion` — turn on Tab completion in your shell
  - `--remove-completion` — turn it off
- [`jive init`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L400-L418) — set up the workspace you are in: Git identity, SSH and signing for each GitHub origin, submodules, package links ([Workspace layout](#workspace-layout))
- [`jive pkg`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L737-L740) — packages in this workspace
  - [`create [<kind…>]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L165-L305) — create a package from the abstraction `jive-abstract-<kind words joined by hyphens>` ([Creating a package](#creating-a-package))
    - `--repository <owner>/<repo>` — the GitHub repository the package goes in; asked for if omitted
    - `--<input> <value>` or `--<input>=<value>` — a template input; asked for if omitted
  - [`load <owner> <repo>`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L93-L162) — add a GitHub repository as a submodule at `packages/<package name>`, or clone it into `./<repo>` outside a workspace ([Loading a repository](#loading-a-repository))
  - [`unload <owner> <repo>`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L307-L325) — remove a loaded repository and its links
  - [`on <owner> <repo> <command> [-- <args…>]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L327-L345) — run a command in a loaded repository; its exit code is jive's
- [`jive user`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L742-L746) — this machine's session
  - [`login`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L349-L394) — sign in with your jive.sh passkey ([Signing in](#signing-in))
    - `--ci` — start an organization session for a GitHub Actions job ([CI sessions](#ci-sessions))
    - `--cicd` — sign in to the legacy provisioning pipeline only
  - [`logout`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/user-commands.ts#L49-L64) — sign out on this machine and remove the cached organization public keys
  - [`whoami`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/user-commands.ts#L7-L47) — print your handle, then your organizations with your teams in each
- [`jive org`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L459-L479) — your organizations
  - [`init`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/org-init-command.ts#L28-L430) — create a new organization backed by a `git-host` repository ([Creating an organization](#creating-an-organization))
    - `--connector <system>` — the git host connector, such as `github`
    - `--repo <owner>/<name>` — the repository the organization deploys from
    - `--name <org-name>` — the organization's name
    - `--hosting <managed|self-hosted>` — where its Convex server runs
    - `--self-hosted-url <url>` — a self-hosted Convex server's address
    - `--admin-key <key>` — a self-hosted Convex admin key; never echoed or logged
  - [`<organization>`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L482-L735) — one organization you belong to
    - [`connectors`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L483-L497) (alias `connector list`) — list installed connectors, their `<connector>.<id>` accounts and each provider's default
      - `--json` — print the full `connectors:discover` answer on stdout
    - [`connect <connector> [<id>]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L522-L591) — connect an account as `<connector>.<id>` (default ID `default`), installing the connector first if needed; owners only ([Connecting accounts](#connecting-accounts-and-running-actions))
      - `--method <id>` — the sign-in option, when the connector offers several
      - `--input <key>=<value>` — an input the sign-in option asks for; repeatable
      - `--resource <provider>.<resource>` — a resource type the account may manage; repeatable
    - [`disconnect <connector>[.<id>]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L593-L624) — disconnect one account as an owner. Omit `.<id>` only when the connector has exactly one active account.
      - `--forget-unreadable` — forget an account whose sealed credential can no longer be opened; the credential may still be valid at the outside system
    - [`on <provider>.<resource> <action>`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L626-L732) — run a resource provider action and print its JSON result on stdout
      - `--connector <connector>.<id>` — use this account instead of the organization's binding or default
      - `--workflow <workflow>` — use that workflow's binding
      - `--<field> <value>` — a typed input field; `@<path>` or `@-` reads the value from a file or stdin
      - `--input -`, `--input @<path>` or `--input '<json>'` — the whole input as JSON
    - [`ssh [options] <destination> [command…]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L502-L520) — ssh with the organization's key; Git runs it for fetches and pushes ([Organization SSH keys](#organization-ssh-keys-and-signing))
    - [`workflows [<workflow>]`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L1019-L1046) (alias `workflow list`, `workflow <workflow> get`) — list installed workflows, or show one's installation status and inputs; runs nothing
      - `--input <field>[=<choice>]` — show one input, or check a fixed choice
    - [`two-factor`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/two-factor-commands.ts#L23-L98) — review requests as a signed-in person outside CI
      - `list` — pending two-factor requests you can review, with action, target, change and time left
      - `deny <challenge-id>` — deny one request by its ID from `list`. If the server does not confirm the denial, run `list` again.
- [`jive daemons`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L420-L444) — list Jive daemons registered on this machine, with state, executable and log, after removing broken registrations
- [`jive upgrade`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L446-L457) — install `@jive-sh/jive@latest` with the package manager that installed jive
- [`jive login --ci`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L349-L368) — sign in to one organization for a GitHub Actions job ([CI sessions](#ci-sessions))

The [flat aliases](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L748-L751) `jive create`,
`jive load`, `jive unload` and `jive on` run the corresponding `jive pkg` commands. `jive login` and `jive whoami`
run the corresponding `jive user` commands.

Tab completion reads a snapshot `jive-daemon` keeps, so it never waits on the network. It completes package kinds,
their input flags and fixed choices, your organizations, and each organization's connectors, `<provider>.<resource>`
names, actions, input flags and `--connector` accounts.

When the connector catalog supplies [generated names](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/org-connectors/cli-names.ts#L11-L66),
help and Tab offer kebab-case resource names, actions and input flags such as `domain-host.record-set` and
`--ttl-seconds`. The original camelCase spellings such as `--ttlSeconds` still work. Use only one spelling per input.
An older catalog supplies no generated names, so use the exact names it lists
([jive-sh/jive#53](https://github.com/jive-sh/jive/issues/53) tracks the rollout). In JSON, keep the
[original field names](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/org-connectors/transcript.test.ts#L956-L968),
including nested keys.

## Decided, not built

These parts of the approved v2 command tree are not in `@jive-sh/jive` yet. Each is tracked in an open issue.

- `jive org <organization> disconnect <connector> <id>` disconnects only that account and keeps the connector
  installed. `jive org <organization> disconnect <connector> [--yes]` lists every account it will disconnect, warns that
  it will uninstall the connector, and defaults to no; `--yes` skips only the prompt. The organization's server refuses
  the whole request, changing nothing, when a workflow or repository depends on what would be removed
  ([jive-sh/jive#50](https://github.com/jive-sh/jive/issues/50)). Today `disconnect` takes one target,
  `<connector>[.<id>]`, and never uninstalls a connector.
- `jive org <organization> workflow <workflow>` gains `counts` and `task list`, `task create --fields <json> [--event
  <event>]`, `task <task-id> get`, `task <task-id> notes` and `task <task-id> move-to <step>`; `move-to` refuses while
  the task is running ([jive-sh/jive#67](https://github.com/jive-sh/jive/issues/67)).
- `jive org <organization> two-factor approve`, and an approval prompt when `jive org <organization> on` meets a
  two-factor-guarded action, retrying once approved ([jive-sh/jive#35](https://github.com/jive-sh/jive/issues/35),
  [Declarative 2FA on resource actions](/organizations/#declarative-2fa-on-resource-actions)). Today the command fails
  with the request's ID.
- `jive pkg create` creates the package's GitHub repository through the organization's git-host connector, pushes a
  signed first commit and adds the submodule in one step
  ([jive-sh/jive#41](https://github.com/jive-sh/jive/issues/41)). Today you create the repository yourself and run `jive
  pkg load`.
- `jive init` and `jive pkg load` match each repository against the repositories every one of your organizations
  declares, ask once when several organizations or connections match, and take the commit name and email from the
  chosen git-host connection ([jive-sh/jive#68](https://github.com/jive-sh/jive/issues/68)). Today exactly one
  organization must declare the repository's GitHub owner.

Connectors have no separate `install` or `uninstall` command: `connect` installs a connector that isn't installed yet
(decided 2026-12-26, [jive-sh/jive#8](https://github.com/jive-sh/jive/issues/8)).

## Signing in

Only `jive-daemon` signs a machine in. `jive user login` asks it on `~/.jive/jive-daemon.sock` to open a sign-in
request at `@jive-sh/server` and opens the approval page, where you approve with your jive.sh passkey
([Sessions](/server/sessions/)). Programs signing in at the same time share one request. The daemon keeps the session
in `~/.jive/session.json`, owner-only. A passkey session ends after a day without use; each use the server confirms
moves the end a day on.

`jive user whoami` prints your handle, a blank line, then `Organizations` with each organization indented and your
teams in it in parentheses, such as `acme (admin, engineering)`. It prints `No organizations` when you belong to none
and `Organizations unavailable` when Jive can't confirm them. Offline, it prints the saved handle followed by `(not
confirmed: can't reach Jive's server)`. It exits 0 when signed in, 3 when signed out, and 1 during a sign-in or when the
check fails ([README](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/README.md#commands)).

`jive user logout` cancels any pending sign-in, removes this machine's personal session and deletes the cached
organization public keys, including an old `~/.jive/ssh/account.pub`. The machine's own key and any CI session stay.

## CI sessions

`jive login --ci` exchanges a GitHub Actions ID token for a short-lived session with one organization. Before using
it, confirm that the organization has deployed `/ci/session`. The [server rollout](https://github.com/jive-sh/jive/issues/49)
remains unverified.

Give the job `id-token: write`. Pin `JIVE_ORGANIZATION` to the organization name and `JIVE_ORGANIZATION_HTTP_URL`
to its HTTPS Convex site origin in the trusted workflow. Whoever controls that address receives the job's ID token.
Run [`jive login --ci`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/README.md#ci-login) before `connectors` or `on`.

```sh
jive login --ci
jive org "$JIVE_ORGANIZATION" connectors
```

Later steps in the same job can reuse the session in `$RUNNER_TEMP/.jive-ci/session.json` (mode `0600` on POSIX).
Keep that directory private and exclude it from caches and artifacts. When the session expires, run `jive login --ci`
again before retrying the command.

Use `jive user login --cicd` only for [legacy provisioning](/server/sessions/#signing-a-pipeline-in). It cannot
authorize connector commands or sign with an organization's SSH key. The CLI rejects `--ci` and `--cicd` together.
Run `jive init` and `jive pkg load` outside CI because they configure a person's Git identity and signing key.

## Connecting accounts and running actions

A connection is named `<connector>.<id>`, such as `maple.prod` or `github.main`; a resource is named
`<provider>.<resource>`, such as `observability.metric` or `git-host.repository`. The two are never mixed in one name,
and an organization can connect several accounts of one connector.

```sh
jive org acme connect maple prod --resource observability.metric --resource observability.log
jive org acme on observability.metric list --namespace cicd
jive org acme on observability.monitor list --connector maple.prod --namespace prod
jive org acme disconnect maple.prod
```

- **`connect`** asks the organization's server (`connectors:connect`) to connect the account. When the connector isn't
  installed, the server commits `jive-connector-<connector>` to the organization's repository and jive prints the
  package, version, commit and repository; run `connect` again once the organization has deployed. For device sign-in,
  jive prints the verification address and code and waits for your approval. A connector with several sign-in options
  asks which one, or takes `--method`; missing inputs are asked for, secret ones without echo
  ([Connecting an account](/resources/connect/), [Connecting Maple](/resources/connect/#connecting-maple)).
- **`on`** reads the organization's installed connectors through `connectors:discover`, checks the resource, action and
  each input against the action's schema, and calls `connectors:on`. It refuses `connection` and `caller` fields.
  Which account runs the action: `--connector` if given, else the organization's binding for the calling repository or
  workflow, else the organization's default connector for that provider
  ([Connections and calls](/resources/providers/#connections-and-calls)).

## Creating a package

```sh
jive pkg create library --repository acme/widget
```

`jive pkg create <kind words…>` uses the abstraction `jive-abstract-<kind words joined by hyphens>`: `jive pkg create
agentic workflow` uses `jive-abstract-agentic-workflow` ([Package names](/packages/names/)). It prefers the
workspace's build at `packages/<abstraction name>/dist/base` and otherwise downloads the latest version from npm, and
its first line says which. It writes the package to `packages/<package name>`, pins the abstraction's version, and
refuses to overwrite an existing folder. Without a kind, it lists the abstractions to choose from.

It asks for every input the template names, or takes it as `--<input> <value>`, and rejects unknown flags. An
abstraction whose entrypoint exports `abstractCreate` can offer numbered choices for an input and run a hook in the new
folder (writing a LICENSE, say). Every kind is also asked for `--repository <owner>/<repo>`, never derived from other
inputs. Before running a template or hook from npm, jive checks the publisher and refuses a deprecated version. Create
the GitHub repository, then add it with `jive pkg load <owner> <repo>`.

## Creating an organization

`jive org init` creates an organization backed by a repository on a git host. It walks you through choosing a
`git-host` connector and signing in, a repository the connected account can write, the organization's name (default
`<owner>-<name>`) and where its Convex server runs. Every answer can be given as a flag; without a terminal, missing
flags are listed before any server call.

```sh
jive org init --connector github --repo acme/platform --name acme-labs --hosting managed
```

### Creating a managed organization

To also render the organization's package in the workspace:

```sh
jive pkg create organization --name acme-infra --organization acme-labs --hosting managed --repository acme/platform
```

The CLI writes the package to `packages/acme-infra`, creates the Jive organization `acme-labs`, and prints its Convex
server address. `--repository` also names the organization's infrastructure repository, which must already exist. Jive
looks for it among the repositories the organization's git-host connections list. When exactly one matches, Jive
checks the connection's authority, the repository's and its owner's IDs, that its default branch is `main`, and that
no other organization holds it, and the CLI prints the repository it recorded.

When Convex confirms the connector query is missing, the command succeeds and prints the organization's app page. Open
it as an owner. The same page lets you finish when a connector needs sign-in, the repository is missing or several
choices match: under **Infrastructure repository**, choose a git-host connector, enable repositories for the account
and select the repository. A refusal, an inconclusive server error or a lost reply exits with status 1 and prints that
page. Keep the rendered package and finish there.

## Workspace layout

A workspace is the nearest git repository from the folder a command runs in: the nearest folder, from there up, that
holds `.git` (a repository's folder, or the file a submodule or worktree has). Inside a submodule, the submodule is the
workspace; to work in an outer repository you `cd` there first. Nothing marks a workspace and there is no flag or
question to pick one. `jive init`, `jive pkg load`, `jive pkg unload`, `jive pkg on`, `jive pkg create` and Tab
completion all use this rule
([workspace rule](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/tool-state/impl.ts)).

Each repository `jive pkg load` adds is a submodule at `packages/<its package.json name>`: `@jive-sh/jive` at
`packages/@jive-sh/jive`, `jive-abstract-library` at `packages/jive-abstract-library`. It's the only layout. A
repository without a `package.json` naming its package can't be loaded, and a checkout of it elsewhere under
`packages/` is refused with the `git mv` that moves it into place. `jive pkg unload` and `jive pkg on` find a loaded
repository by its GitHub URL in the workspace's `.gitmodules`
([layout](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/tool-state/workspace-layout.ts)).

### Initializing a workspace

Run `jive init` from the workspace root. Outside a git repository it first makes one on `main`. A workspace without
an `origin` gets only a Git name and email; add a GitHub origin and run `jive init` again to set up SSH and signing.

For each repository, jive reads the GitHub owner from its `origin`, or from `.gitmodules` for a submodule not checked
out yet, and asks `jive-daemon` which of your organizations declares that owner: exactly one organization's server must
declare a `git-host` resource of type `organization` with that ID, ignoring case. The Jive organization can have
another name. When none or several match, or a server can't answer, jive stops. Each checkout can use a different
organization's key.

For a repository whose owner resolves to `studio`, jive sets only that repository's local Git config:

- `user.signingKey` is `~/.jive/ssh/orgs/studio.pub`, with `gpg.format=ssh`, `commit.gpgSign=true` and
  `gpg.ssh.program` set to `jive-ssh-sign`.
- `core.sshCommand` runs `jive org studio ssh`, with `ssh.variant=ssh` and `url."git@github.com:".insteadOf
  "https://github.com/"`.

It also rewrites every GitHub URL in existing `.gitmodules` files, at every depth, to
`https://github.com/<owner>/<repo>`, unstaged, never creating a `.gitmodules` file; checks out missing submodules over
SSH; and links the workspace's packages ([Workspace links](#workspace-links)). The Git name and email come from your
jive.sh profile, else the root's local config, else a prompt. Safe to run again.

### Loading a repository

In a workspace, `jive pkg load <owner> <repo>` clones the repository, or adopts a checkout of it already there and
keeps its uncommitted work. It stages only the new `.gitmodules` entry and gitlink. Other GitHub URLs in `.gitmodules`
move to HTTPS and stay unstaged. Jive commits nothing.

Jive [links eligible workspace dependencies first](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/bun/impl.ts#L40-L75).
With direct links, it passes them to `bun add --no-save`. Otherwise it runs `bun install`. Only the loaded checkout
gets an install. Jive then [refreshes links to and from that checkout and initializes it](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/program.ts#L148-L159).

Outside a repository, Jive clones into `./<repo>` and runs `jive init` there. If you omit `<repo>` and GitHub
confirms that `<owner>` does not exist, Jive reports `No access to an org named <owner>`.

`jive pkg unload <owner> <repo>` removes the workspace's links into the repository, runs `bun install` in each package
that had one so it gets its registry copy back, and removes the submodule. Save local changes first.

### Workspace links

Each package has its own repository, manifest, lockfile and pipeline. A workspace link points `node_modules/<name>`
to a local checkout or its matching `dist/base` build. Creating a symlink leaves `package.json` and the lockfile
alone. Installing dependencies can change the lockfile.

Before installation, Jive links required entries in `dependencies` and `devDependencies` when a single eligible
workspace package matches the name and version range. It follows only runtime dependencies of linked packages.
After installation, Jive can replace an installed copy with a local version outside the range and reports the
mismatch. If Bun restores registry copies, run `jive init` at the workspace root to [refresh links](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/README.md#L373-L400).

### Command echo

Before each git or bun command whose output you see, jive prints the command on stderr, in teal when stderr is a
terminal and `NO_COLOR` is not set, as a command you could paste and run from where you ran jive: `-C <folder>` (git)
or `--cwd <folder>` (bun) when it runs elsewhere, and each `-c key=value` on a line of its own
([shell-command.ts](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/command-echo/shell-command.ts)):

```
git \
  -c 'core.sshCommand=/home/ada/.bun/bin/jive org studio ssh' \
  -c ssh.variant=ssh \
  -c url.git@github.com:.insteadOf=https://github.com/ \
  clone https://github.com/acme/widget /home/ada/src/widget
```

## Organization SSH keys and signing

Each Jive organization owns one SSH key, for signing commits and for Git over SSH. A Jive account has no SSH key. The
private key stays sealed on the organization's own server
([Organization passkey setup](/resources/connect/#organization-passkey-setup-v1)); your machine caches only the public
half, one file per organization, at `~/.jive/ssh/orgs/<organization>.pub`
([jive-home.ts](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/jive-home.ts#L26-L31)).
GitHub must know that public key as an SSH authentication key and as a signing key.

1. The organization is always named: `jive org studio ssh` names it for a connection, and for a commit Git passes the
   repository's `user.signingKey` to `jive-ssh-sign` as `-f`, whose path names it. No environment variable or machine
   default picks one.
2. The command checks your session with `jive-daemon` and asks it for the organization's public key. The daemon makes a
   session token for that organization on this machine and reads the key from `keys:sshPublicKey` on the
   organization's server.
3. OpenSSH asks for the signature on `~/.jive/signing-agent.sock`. The
   [agent](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/signing-agent/impl.ts)
   accepts only a key that matches exactly one organization, and asks that organization's server to sign through
   `keys:signWithSshKey`.

Signing and connecting need OpenSSH (`ssh` and `ssh-keygen`), a running `jive-daemon` and a signed-in person with access
to the organization's key; a pipeline session can't sign. When the session has ended, the command stops before OpenSSH
runs and says so: run `jive user whoami`, then `jive user login`. When the daemon isn't running, `jive daemons` shows
its state and log, and `jive upgrade` registers and starts it again. jive never writes to `~/.ssh` and needs no GitHub
token, GitHub CLI or credential helper.

To reach a server that accepts the organization's key:

```sh
jive org studio ssh user@host
```

jive passes `-F none`, `IdentityAgent=~/.jive/signing-agent.sock`, `IdentityFile=~/.jive/ssh/orgs/studio.pub`,
`IdentitiesOnly=yes`, `PKCS11Provider=none` and `SecurityKeyProvider=none` to `ssh` before your arguments
([SSH options](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/modules/ssh-wrappers/through-agent.ts#L30-L51)).
`-F none` skips `~/.ssh/config` and `/etc/ssh/ssh_config`. Use the actual hostname in place of a configured alias
and supply the user, port (`-p`) and jump host (`-J`) as needed. The command exits 255 before
contacting the daemon when you pass `-i`, `-F`, or `-o` with `IdentityFile`, `IdentityAgent`, `IdentitiesOnly`,
`CertificateFile`, `PKCS11Provider` or `SecurityKeyProvider`. `-G` prints the configuration without asking the daemon.
Forwarding the agent (`-A`) lets the remote host ask for signatures with any organization key the agent lists.

To sign a file:

```sh
jive-ssh-sign -Y sign -f ~/.jive/ssh/orgs/studio.pub -n file release.tar
```

This writes `release.tar.sig`; verify it with `ssh-keygen -Y verify` and an `allowed_signers` file. `-Y sign` needs
exactly one `-f` naming a file in `~/.jive/ssh/orgs/`. Both commands exit 255 on refusal and otherwise with OpenSSH's
exit code.

**Decided** (Alex, 2026-11-01): signing and pushing need no GitHub sign-in, no GitHub CLI and no git credential helper.

## Programs it installs

| Program | Does | Status |
| --- | --- | --- |
| `jive` | The CLI on this page | Built |
| [`jive-daemon`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/daemons/jive-daemon.ts) | Started at login. Holds this machine's session, signs the machine in, and serves the SSH agent protocol on `~/.jive/signing-agent.sock`, holding no private key: it forwards each signature to the organization's server. On `~/.jive/jive-daemon.sock` it answers `jive`, `jive-ssh-sign` and other local Jive programs, and keeps the Tab completion snapshot and the `jive pkg create` cache fresh | Built |
| [`jive-ssh-sign`](https://github.com/jive-sh/jive/blob/b069af687882428af8a1bcc6ece03e3e358afb16/src/entrypoints/jive-ssh-sign.ts) | What Git runs as `gpg.ssh.program`: ssh-keygen through the agent, with the session check before `-Y sign`. Verification needs no session | Built |

## Removed commands

| Command | Use instead | Removed in |
| --- | --- | --- |
| `jive provision <kind> <name>` | Organization deploy runs each wired resource's `setup` ([Provisioning](/resources/provision/)); run other actions with `jive org <organization> on` | [0.36.0](https://github.com/jive-sh/jive/commit/36c72b202385b5c6b06f78694d82dd89d9785e62) |
| `jive-ssh` | `jive org <organization> ssh`. Run `jive init` in each workspace set up by 0.36.x or earlier before your next fetch or push | [0.37.0](https://github.com/jive-sh/jive/commit/92847298b66fcc422acb90930f731dd4f07aa005) |
| `~/.jive/ssh/account.pub`, the account key | The organization's key at `~/.jive/ssh/orgs/<organization>.pub`; `jive user logout` deletes an old `account.pub` | 0.36.0 |
| `jive connect <provider kind>` (never built) | `jive org <organization> connect <connector> [<id>]` | Replaced by the v2 tree |
| `jive-native-host` | Nothing: the browser extension was dropped for v1 ([Browser extension](/resources/connect/#browser-extension-dropped-for-v1-marked-for-deletion)); `jive-daemon` removes its leftover Chrome manifest | [0.35.0](https://github.com/jive-sh/jive/commit/ad125ecc461ca9f4c4a0b958ce7d47f3d88590b2) |
| `jive-ssh-keygen` | `jive-ssh-sign`; run `jive init` in repositories jive 0.7.0 set up | 0.9.1 |
