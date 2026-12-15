---
title: CLI
description: Sign in to Jive, work across repositories, manage connectors, use named resources and inspect workflows.
---

Use `jive` to work on several packages in one checkout. Each package keeps its own Git repository and pipeline.
Install `@jive-sh/jive` from npm with Bun and check which commands your version offers.

```sh
bun add -g @jive-sh/jive
jive --version
jive --help
```

**CLI v2 preview.** These changes are unreleased. The default CLI in the preview includes
[connector management and named resources](#manage-connectors-and-use-named-resources).
It still uses the account key for Git. Organization Git access and task changes remain disabled.
[Older installations and CI](#older-installations-and-ci) can keep their existing commands.

## Commands

Run `jive` without arguments for root help, or use `--help` or `-h` at the level you need, for example
`jive user --help`. Enable Tab completion with `jive --setup-completion` and remove it with
`jive --remove-completion`. Run these flags and `--version` on their own.

### Sign in and choose an organization

```sh
jive user login
jive user whoami
```

Approve the [sign-in request](/server/sessions/#signing-a-program-in-with-a-passkey) with your jive.sh passkey.
Programs asking at the same time share one prompt. Keep `~/.jive/session.json` private. Each machine needs
its own session. Here is the output for `ada`, a member of two organizations.

```text
ada

Organizations
  acme
  studio
```

Use a name from this list after `jive org`. Tab offers your signed-in organizations. Each name appears once,
in alphabetical order. `No organizations` means Jive confirmed an empty list. `Organizations unavailable` means
Jive couldn't confirm memberships for this session. Offline, the saved handle is marked
`(not confirmed: can't reach Jive's server)`.

Both `jive user whoami` and `jive whoami` renew a confirmed personal session. Both exit with 0 for a session
(including an unconfirmed offline session), 3 when signed out and 1 during sign-in or on a failed check.
Scripts that need just the account line can keep using `jive whoami`.

Run `jive user logout` to cancel a pending personal sign-in and sign out the CLI and browser extension on this
machine. Jive removes its [cached organization public keys](#organization-ssh-keys) and the legacy
`~/.jive/ssh/account.pub`. It keeps your device credential, unrelated SSH keys and any active CI session.
Other machines stay signed in.

Use the CLI installed alongside the daemon on macOS or Linux. If the daemon cannot confirm cleanup, the
command reports an error. You can repeat `jive user logout` to finish cleanup even after the session has ended.

In a GitHub Actions job with `id-token: write`, `jive user login --cicd` exchanges the job's OIDC identity
for a pipeline session without a passkey. Keep [existing pipeline commands](#older-installations-and-ci)
and permissions on pinned versions.

### Work with packages

Here `team` is the GitHub owner and `site` is the repository. Give them as separate words for `load`, `on` and
`unload`. The Jive organization might be `acme`. This example checks the status of a loaded repository.

```sh
jive pkg on team site git -- status --short
```

| Command | What it does |
| --- | --- |
| `jive init` | Sets up the nearest Git repository as a workspace. Outside a repository, creates one on `main`. Checks out missing submodules, configures Git and restores [workspace links](#workspace-links). See [which identity it uses](#git-in-a-mixed-workspace). |
| `jive pkg create [<kind…>]` | Writes a package from a template in the workspace. Omit the kind to choose from a list. |
| `jive pkg load <owner> <repo>` | **Pending organization Git access.** Adds a repository and its nested dependencies using [one selection per repository](#git-in-a-mixed-workspace). |
| `jive pkg on <owner> <repo> <command> [-- <args…>]` | Runs the command in a loaded checkout and returns its exit code. Put the command's flags after `--`. |
| `jive pkg unload <owner> <repo>` | Removes links to the package, runs `bun install` in affected dependents to restore registry copies and removes the submodule checkout and its Git directory. Save local work first, including work in nested repositories. |

### Create a package

Run `jive pkg create library --help` or `jive create library --help` from any directory.
Both show usage and list template inputs when they are in the local cache.
Neither command contacts npm, prompts for inputs, runs template code or writes files.

To create the package, run this inside the workspace.

```sh
jive pkg create library --repository team/widget
```

The [kind words](/packages/names/#how-the-cli-finds-packages-by-name) select
the template, here `jive-abstract-library`. Give each input as `--<input> <value>` or `--<input>=<value>`,
or answer the prompts. For a numbered choice, a flag takes the option's value. `--repository <owner>/<repo>`
is a separate input. The package's name in `package.json` determines the directory under `packages/`.

Jive prefers the abstract built at `packages/<abstract>/dist/base`. For npm packages, the daemon checks the
registry every five minutes and caches template inputs and choices. An abstract can run a hook after writing
the files, for example to add a license. Jive refuses to overwrite an existing directory.

Scaffolding doesn't create the GitHub repository. Once it exists, add it with the [load command for your
version](#workspace-layout).

### Creating a managed organization

```sh
jive pkg create organization --name acme-infra --organization acme-labs --hosting managed --repository acme/platform
```

The CLI writes the package to `packages/acme-infra`, creates the Jive organization `acme-labs`, and prints its
Convex server address. Since CLI 0.29.0, `--repository` also identifies the organization's infrastructure repository.
The repository must already exist to be selected. Jive looks for the full owner and repository name through the
organization's git host connectors whose connections have repositories enabled. When one choice matches, Jive
verifies it through that connection and the CLI prints the recorded repository. Its default branch must be `main`.

When Convex confirms the connector query is missing, the command succeeds and prints the organization’s app page.
Open it as an owner. If the connector is unavailable, retry or choose Set up later and return when it is available.
You can also finish there when sign-in or a choice is needed. Under **Infrastructure repository**, choose a git host
connector that offers repositories, enable them for the account that controls the repository, and select it.
A refusal, an inconclusive server error or a lost selection reply exits with status 1 and prints the same page.
Keep the rendered package and continue there.

### Workspace layout

The nearest folder at or above the current directory that contains a `.git` directory or file is the workspace
root. Inside a submodule, that submodule is the workspace. Change to the outer repository to work there.
Package commands and Tab completion use the same rule.

For an existing account-key workspace, `jive load team site` adds `team/site`. With organization Git support,
the equivalent command is `jive pkg load team site`. Outside any repository, load clones into `./site` and sets
up that checkout. Inside a workspace, load works in three steps.

1. Clone or adopt the matching checkout at `packages/<package name>`. For example, `@team/site` goes in
   `packages/@team/site`. Jive keeps uncommitted work when it adopts a checkout. A missing package name or a
   checkout elsewhere under `packages/` prevents the load. For a misplaced checkout, Jive prints the `git mv` command.
2. Stage the new submodule's `.gitmodules` entry and Git link (the commit the workspace records for the submodule).
   Other edits stay unstaged. Jive makes no commit.
3. Finish setup. Jive configures Git, runs `bun install` and links workspace dependencies and dependents.
   A repeat load reuses the checkout.

`pkg on` and `pkg unload` find the repository by its GitHub URL in `.gitmodules`. Tab completes loaded owners
and repository names.

Jive prints visible Git and Bun commands to stderr before running them. It uses teal in a terminal unless
`NO_COLOR` has a value. Look for `-C <folder>` (Git) or `--cwd <folder>` (Bun) to see where the command runs.
Here is how Jive [formats the command](https://github.com/jive-sh/jive/blob/c8a4ade3e1e9f2a8e9a6bc81fd4e6ff6292d16cb/src/modules/command-echo/shell-command.ts)
for a legacy clone.

```
git \
  -c core.sshCommand=/home/ada/.bun/bin/jive-ssh \
  -c ssh.variant=ssh \
  -c url.git@github.com:.insteadOf=https://github.com/ \
  clone https://github.com/team/workspace /home/ada/src/workspace
```

### Workspace links

When you run `jive init` or load a package, Jive links installed dependencies under `node_modules/` to their local checkouts, or to
`dist/base` for a package built by a Jive abstract. Linking leaves manifests and lockfiles alone, so CI still
installs each repository's own pins. Check the link report for version mismatches, duplicate names or missing
builds. After `bun install` restores registry copies, run `jive init` again from the workspace root.

### Git in a mixed workspace

**Pending organization Git access.** The account-key CLI still uses [the earlier setup](#older-installations-and-ci).
With organization support, `jive init` considers the root and each workspace repository. `jive pkg load team site`
checks the repository being added and its nested checkouts. Jive discovers dependencies before changing the
checkout, including repositories that will appear only after cloning.

Each Jive organization declares the repositories it owns. Jive checks the declarations of the organizations
you belong to. Two organizations can declare the same repository. Each eligible Git host connection in
those organizations counts as one match. A repository's deployment assignment stays separate.

In the proposed organization template, add the repository to `jive.organization.repositories` in the
organization package's `package.json`. This example shows one entry for `team/site`.

```json
{
  "host": "github.com",
  "id": "team/site",
  "immutableId": "42",
  "ownerImmutableId": "9"
}
```

Use the actual repository and owner IDs from the Git host. Jive checks both IDs so a transfer or a new
repository with the old name cannot inherit the selection. The declaration itself grants no access.

This workspace spans two organizations.

| Repository | Eligible connections | Result |
| --- | --- | --- |
| `team/site` | `acme` only, one connection | Jive selects it automatically. |
| `team/demo` | None | Jive warns and skips Git setup and fetch for this repository. |
| `team/api` | Two connections in `acme` | Choose one in the first row. |
| `team/docs` | One in `acme` and one in `studio` | Choose one in the second row. |

Jive shows all ambiguous rows in **one prompt**, with the connection and author details for each choice.
If the second Acme connection and the Studio connection are each numbered 2, enter `2 2`. With no ambiguous
rows there is no prompt. An invalid choice or a missing terminal stops an ambiguous checkout.

The [Git host resource provider](/resources/providers/#git-host-connections) supplies the selected connection's
author name and email, the repository and owner IDs, and the authorized SSH remote. Jive rechecks those values
and sets `user.name` and `user.email` locally in each repository. Two connections can supply different authors
while using the same organization's key. The choice leaves the organization's CI connection and deployment
ownership unchanged.
All Git settings go into the target repository with `git config --local`. Jive leaves the global Git
configuration, SSH configuration and unrelated repositories alone.

For each commit signature, fetch or push, the organization must confirm current membership, the selected
connection, the repository and owner IDs, and permission for that operation. A refused or unverifiable choice
stops the operation. Jive never retries with personal credentials or a different connection or organization.
A confirmed empty result is the only reason to treat a repository as unmatched.

### Organization SSH keys

**Pending.** Each organization owns one SSH key for commit signing and Git transport across all its connections.
A v2 personal account has no SSH key. The private key stays encrypted on the organization's server, which signs
requests after checking access. When an owner approves key registration, the connector checks both
authentication and signing and adds the public key wherever it's missing. If registration fails, the error
identifies the connection. Other keys stay in place.
On GitHub, each new entry is titled `Jive - <org>`, for example `Jive - acme`. The connector checks the
public key itself, so an entry with a different title does not create a duplicate.

Personal login saves one public key per authorized organization at `~/.jive/ssh/<org>.pub`. Both Acme connections
above refer to `~/.jive/ssh/acme.pub`. Each connection still needs [matching host registrations](/resources/providers/#git-host-connections).
The filename selects a key. Jive checks the stable organization ID, current
account and key separately. A copy of the file grants no access.

- After a key rotation or organization rename, run `jive user whoami`. When Jive confirms the same organization
  ID, it updates the cached key or saves it under the new name and removes the old file. For example, if
  `acme` becomes `acme-labs`, use `~/.jive/ssh/acme-labs.pub` in place of `~/.jive/ssh/acme.pub`.
- Jive removes the cached key when it confirms revocation or loss of membership. If another organization
  takes the old name, it cannot inherit that key. Sign in again to load keys for new memberships.
- `jive user logout` invalidates personal signing access and removes the cached public keys, including a legacy
  `~/.jive/ssh/account.pub`. It leaves the [machine credential](/server/sessions/#signing-a-program-in-with-a-passkey)
  and any pipeline session in place.
- During migration, `account.pub` is reserved for legacy use. An organization named `account` cannot use that
  filename. If a name would leave the SSH directory, collide by case or point through a link, Jive must refuse
  it. Don't rename, copy or symlink a key to work around a refusal.

**Proposed Git configuration.** Git would pass the same absolute public-key path to `jive-ssh-sign` with
`-f` through `user.signingKey` and to `jive-ssh` with `-i` through `core.sshCommand`. Local settings would record
the selected organization, connection, repository identity and authorized remote. They cannot grant access.

## Inspect an organization

Use a name from `jive user whoami`. These reads require the installed CLI and daemon, a signed-in member
and a managed organization with the corresponding queries deployed. Jive checks membership even if you type the name.
A missing query or a refused read fails the command without printing a partial list.

```sh
jive org acme connector list
jive org acme workflow list
jive org acme workflow release get
jive org acme workflow release counts
jive org acme workflow release task list
jive org acme workflow release task task-42 get
jive org acme workflow release task task-42 notes
```

Replace `release` and `task-42` with a workflow name and task ID from the lists. Tab can complete both.
To inspect a workflow named `list`, use `jive org acme workflow list get`.

| Command ending | Output |
| --- | --- |
| `connector list` | One installed connector name per line, including installations with no connected accounts. An empty list prints nothing. |
| `workflow list` | One installed workflow name per line. |
| `<workflow> get` | JSON with the registered version, budgets and graph. |
| `<workflow> counts` | JSON counts by line, step and end state. Avoid adding them together because a line and an end state can share a queue. |
| `<workflow> task list` | Retained task IDs, one per line, including tasks at places no longer in the graph. Listing and ID completion need the organization's task ID query. |
| `<task-id> get` | JSON with fields, file references, positions and retained step runs. |
| `<task-id> notes` | A JSON array of retained step-run notes, oldest first. Separate requeue reasons and notes from pruned runs are omitted. |

### Manage connectors and use named resources

Sign in as a person with the CLI installed alongside a matching `jive-daemon`. Jive's
`organizations:currentMember` must confirm your session, membership, role and the selected organization's
managed deployment. Each required action must report version 1 support for the exact operation.
The daemon checks again when you run the command, even if you typed the name yourself.
Neither Tab completion nor a successful support check grants access.

| Command after `jive org acme` | Requirements |
| --- | --- |
| `connector install <connector>` | An owner must first [choose the account for the source repository](/resources/connect/#manage-connectors-from-the-cli). The organization's server must already have `read` and `write-source` access through that account. All resource types start unchecked. Installation grants no permissions. |
| `connector uninstall <mount>` | A current owner gives the installed name from `connector list`. The deployment must be able to [verify safe removal](/resources/connect/#manage-connectors-from-the-cli). The standard template cannot do this. |
| `resource <provider>.<resource-name> <operation> [--input <json>]` | The organization must publish the [named resource](/resources/provision/#organization-resources). You need permission for the operation on its assigned connection. |

For example, suppose `acme` publishes the repository `team/web` as `git-host.site`. With read access,
you can inspect the repository without changing your Git setup.

```sh
jive org acme resource git-host.site get
```

For a Git repository, only `get` is available. Keep [deployment jobs](#older-installations-and-ci) on their existing commands.

### Provision a GitHub Pages site

**Unreleased CLI v2 preview.** The CLI and the organization's server must both use the preview static site
provider. The server also requires the preview GitHub connector. The [frozen dependencies](/resources/provision/#github-pages)
do not support this command.

```sh
jive org acme resource static-site-host.docs provision
```

In this example, `acme` assigns the name `static-site-host.docs` to the site for `team/handbook`.
You must already have `administer` permission for that site through its assigned connection.
If the repository has no site, Jive enables GitHub Pages with GitHub Actions as the publishing source.
If the site exists, Jive leaves it unchanged. Each successful call prints the same result.

```json
{"status":"ready","resource":{"id":"team/handbook"}}
```

`ready` means the site exists. The command publishes no files and does not check publication status.

The operation takes no arguments. Omit `--input` or pass `--input '{}'`. Jive rejects any fields, including `domain`.

### List objects in a bound bucket

**Unreleased CLI v2 proposal.** The published `jive-abstract-resource-provider-object-store@0.2.0`
defines the arguments and result for `listObjects`. The proposed command lists keys that start with
the supplied prefix in one bucket. Sign in as a member of the managed organization using a matching
CLI and `jive-daemon`. The deployment must report version 1 support for `Index` on `namedResources:index`
and `Operation` on `namedResources:call`.

For this example, `acme` must explicitly register `object-store.build-artifacts` in the organization
template's `src/convex/resources.ts`. The binding selects one bucket and one mounted connection.
That exact account must have buckets enabled. You must already have explicit `read` permission on
the bucket through that connection. Neither installing a connector nor binding a workflow resource
registers a CLI name. Registration grants no access. Jive never tries another account.

```sh
jive org acme resource object-store.build-artifacts listObjects --input '{"prefix":"releases/"}'
```

This example page shows one matching key, its size in bytes and a cursor for the next page.

```json
{"status":"listed","objects":[{"key":"releases/site.tar","size":4096}],"cursor":"n8Jv2Q=="}
```

If `cursor` is `null`, stop. Otherwise, repeat the command with the identical prefix and the opaque
cursor from that page. This example uses the cursor above.

```sh
jive org acme resource object-store.build-artifacts listObjects --input '{"prefix":"releases/","cursor":"n8Jv2Q=="}'
```

In scripts, use a JSON encoder to preserve the cursor exactly and quote the entire `--input` argument.
The binding supplies the bucket ID and connection. The proposed object-store command excludes bucket
enumeration, `getObject`, signed downloads, mutations and provisioning.

### Create and move tasks

**Pending.** The preview disables task creation and manual moves. Who may perform each action is still
undecided. These examples show the planned syntax.

```text
jive org acme workflow release task create --fields '{"version":"1.2.0"}' --event submitted
jive org acme workflow release task task-42 move-to review
```

`task create` takes a JSON object in `--fields`. The event is optional. In the second example,
`move-to review` makes `review` the next step for `task-42` without replaying an event. Name only the step.
If several queues lead to it, Jive uses that step's dedicated manual-entry queue.
If the task is running, Jive names the running step and refuses the move. The task stays in place.
Jive schedules no move for later.

## Older installations and CI

Check `jive --version` and `jive --help` before changing a script. Keep the CLI and its daemon on matching
versions. After upgrading, restart `jive-daemon`. A new command name alone doesn't enable organization Git.

| Existing command | Migration guidance |
| --- | --- |
| `jive login`, `jive whoami` | Keep these on older installations. Use `jive user login` and `jive user whoami` for the grouped interface and membership list. |
| `jive create`, `jive on`, `jive unload` | Existing spellings remain during migration. Use `jive pkg create`, `jive pkg on` and `jive pkg unload` where available. |
| `jive init`, `jive load <owner> <repo>` | On account-key installations these configure legacy workspaces. Wait for organization Git support before migrating a checkout. Never run an old client to bypass an organization access error. |
| `jive login --cicd` | Keep this spelling in pinned jobs. `jive user login --cicd` is the grouped form for exchanging the job's GitHub Actions OIDC identity for a pipeline session. |
| `jive provision <kind> <name>` | Keep the deploy hook's arguments and JSON output handling. `jive org … resource …` is a separate interface. |
| `jive npm-passkey --repository <owner>/<repo>` | Selects the registered repository's organization for npm passkey setup through the browser extension. The organization's passkey is separate from its SSH key. |

**Legacy checkout behavior.** [CLI 0.29.0](https://github.com/jive-sh/jive/blob/6a7edbdd19e04e827f8da14dd75cd2764f5526f8/README.md#git-identity)
uses the account public key at `~/.jive/ssh/account.pub`. `jive init` uses a complete Git name and email from
Account → Profile, then the root's local configuration, then a terminal prompt if needed. It normalizes GitHub
URLs in existing `.gitmodules` files to HTTPS, fetches over SSH and leaves checked-out submodules at their
current commits. `jive load` copies the workspace identity. On a new load it stages only the new submodule
entry and Git link. Other GitHub URLs in the workspace's `.gitmodules` may change to HTTPS without being
staged. Older clients can overwrite organization settings, so keep them away from migrated workspaces.

For example, in an existing legacy workspace, use `jive load team site` and then
`jive on team site -- git status --short`. An incorrect argument count prints the load command's usage
and exits with status 2. See `jive load --help` for the syntax installed on your machine.

For example, a Convex deploy hook runs `jive login --cicd` and captures `jive provision convex-deployment acme`.
An npm publishing hook that uses direct job identity runs `jive provision connector-package-registry @team/site`
without a separate login. Keep each [hook's pinned version and sign-in flow](/packages/cicd/#cli-compatibility) until its replacement has passed CI.
Never print provisioning output to a log. See [Provisioning](/resources/provision/) for flags and credential handling.

## Programs it installs

Installation registers `jive-daemon` to start at login through a macOS LaunchAgent, a Linux `systemctl --user`
unit or a Windows scheduled task. `jive daemons` repairs registration records and lists each daemon's state,
executable and log. `jive upgrade` installs the latest version with the package manager that installed the CLI.

| Program | Purpose |
| --- | --- |
| `jive-daemon` | Manages the session on `~/.jive/jive-daemon.sock` and serves the SSH agent on `~/.jive/signing-agent.sock`. |
| `jive-ssh` | Runs OpenSSH for Git transport and direct SSH. |
| `jive-ssh-sign` | Runs `ssh-keygen` through the agent for signing. Passes other operations, including verification, through without a sign-in check. |
| `jive-native-host` | Relays messages between the [browser extension](/resources/connect/) and the daemon. |

Repositories configured by CLI 0.7.0 may still name `jive-ssh-keygen`. Run `jive init` with a compatible CLI
to configure `jive-ssh-sign`.

### SSH and file signing outside Git

A shell, a remote command, a tunnel, an SSH client using the agent and a file signature need no repository.
**Git access alone never authorizes these uses.** Keep existing server access and trusted signer entries
in place until their replacements work. A Git host connection doesn't update a server's `authorized_keys`.

On an [existing account-key installation](https://github.com/jive-sh/jive/blob/6a7edbdd19e04e827f8da14dd75cd2764f5526f8/README.md#using-your-jive-key-for-other-ssh),
use the remote username for an already authorized host. These examples open a shell, run a command,
forward local port 8080 to port 80 on the remote machine and print the SSH configuration, respectively.

```sh
jive-ssh user@host
jive-ssh user@host hostname
jive-ssh -N -L 127.0.0.1:8080:127.0.0.1:80 user@host
jive-ssh -G user@host
```

`-G` requires no sign-in or running daemon and opens no SSH session. The legacy wrapper refuses `-i`.
Overriding `IdentityAgent` or `IdentitiesOnly` has no effect there. `-o IdentityFile=…` adds another key.
Avoid `-A` and `ForwardAgent=yes` unless you intend to let the remote host request signatures from your agent.

An OpenSSH-compatible GUI can use the agent directly. This example shows the legacy host settings.

```text
Host myserver
  HostName host
  User user
  IdentityAgent ~/.jive/signing-agent.sock
  IdentityFile ~/.jive/ssh/account.pub
  IdentitiesOnly yes
```

To sign `release.tar` outside a repository with an existing authorized account key, use a namespace such as
`file`. The signature goes into `release.tar.sig`. To verify, use the same namespace and a principal listed
in your trusted `allowed_signers` file, here `ada@example.com`.

```sh
jive-ssh-sign -Y sign -f ~/.jive/ssh/account.pub -n file release.tar
ssh-keygen -Y verify -f allowed_signers -I ada@example.com -n file -s release.tar.sig < release.tar
```

#### Choose an organization for direct use

**Pending in CLI v2.** Only use these examples with wrappers that support organization keys. Older wrappers
ignore `JIVE_SSH_ORG` and may use the legacy account key for SSH. With v2 support, set `JIVE_SSH_ORG`
in your shell to select a default for direct SSH and file signing.
Use an organization name from `jive user whoami`. With Acme selected, the wrappers supply
`-i ~/.jive/ssh/acme.pub` for SSH and `-f ~/.jive/ssh/acme.pub` for signing when you omit those options.

```sh
export JIVE_SSH_ORG=acme
jive-ssh user@host
jive-ssh user@host hostname
jive-ssh -N -L 127.0.0.1:8080:127.0.0.1:80 user@host
jive-ssh-sign -Y sign -n file release.tar
```

To sign a stream, omit the filename or pass `-`. The signature goes to standard output.
Save the original bytes for verification. For example, if your trusted `allowed_signers` file lists
Acme's public key under the principal `acme`, you can sign and verify the archive like this.

```sh
jive-ssh-sign -Y sign -n file < release.tar > release.stdin.sig
ssh-keygen -Y verify -f allowed_signers -I acme -n file -s release.stdin.sig < release.tar
```

Use the same namespace for signing and verification. The `git` namespace requires repository authorization.

An explicit public-key path wins over the shell default. For example, these calls select Studio even with
`JIVE_SSH_ORG=acme`.

```sh
jive-ssh -i ~/.jive/ssh/studio.pub user@host
jive-ssh-sign -Y sign -f ~/.jive/ssh/studio.pub -n file release.tar
```

In the [mixed workspace](#git-in-a-mixed-workspace), Git passes Studio's key explicitly for `team/docs`.
It uses `-i` for a fetch or push and `-f` for a commit. Changing the shell default cannot switch that repository
to Acme. An invalid, unknown or unauthorized selection stops the request. Jive never tries another key.

`jive-ssh -G user@host` still prints configuration without authentication. The default leaves non-signing
`jive-ssh-sign` operations alone. In particular, `-Y verify -f allowed_signers` still reads the trusted signers.
Use `unset JIVE_SSH_ORG` to clear the shell default.

**Organization owners only.** In v2, only a current owner may use the organization's key for direct SSH
or to sign a file outside Git. Repository access alone grants neither permission.

For direct SSH, `~/.ssh/known_hosts` must already contain exactly one distinct Ed25519 host key for the
destination host and port. Jive looks up `host` for port 22 and `[host]:port` for other ports.
The server must present that host key. It must also accept the organization's key for the requested login.
Jive refuses the username `git` on any host. It also refuses direct SSH to `github.com` and
`ssh.github.com` for any username.

Direct GUI access to organization keys is still pending.
Keep your working GUI settings until your client and organization support direct use.

#### Troubleshooting

If a GUI reports `agent refused operation`, check `jive whoami` and `jive daemons`. The wrappers print a reason
when the daemon is unavailable, the session has ended or the server is unreachable. Check the remote username
and existing host authorization before changing any key.
