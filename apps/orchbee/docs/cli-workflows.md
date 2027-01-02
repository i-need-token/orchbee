# Native CLI Workflows

## Windows: create a usable Workspace first

```powershell
orchbee workspace create
orchbee workspace create --cwd C:/code/demo --label main --format json
orchbee project create --label demo
orchbee workspace set-project <workspace> --project demo
orchbee project dissolve demo
```

The first command starts the background Session when it is not running and says so on standard error. The two Workspace creation commands each launch a Workspace and default shell in one request, with no required Project/label or automatic AI program. Placement defaults to ungrouped; only explicit `--project` selects an existing Project. Read `workspace.result` in `orchbee.workspace.creation` v1, including required-nullable `projectId`. Existing exec/profile/env/geometry and optional focus controls remain available. The last four commands change organization metadata while preserving stable IDs, directories, PTYs and global order. Projects may organize multiple repositories; ordinary and worktree Workspaces are peers.

```powershell
orchbee workspace close <workspace> --confirm
orchbee project close-all <project> --confirm
orchbee operation status <operation-id>
orchbee operation resume <operation-id> --generation <attempt> --confirm
```

Ordinary close affects only the selected Workspace and preserves checkout and branch. Project close-all closes captured members and retains the Project. Dissolve only ungroups, retaining Workspaces. Never replay unknown mutations automatically. The Linux and macOS examples below retain their separately declared creation flow; current Windows behavior follows the [creation contract](windows-workspace-creation.md).

Windows directory Workspace quick start and the existing Linux and macOS headless `orchbee`
CLI sequence: start the local Session, build a Project/Workspace/directory, launch and
drive a terminal, inspect worktrees, observe Agents, and close cleanly. The
command inventory lives in the [README](../README.md); the full grammar,
target rules, and failure matrix are owned by
[native CLI query](native-cli-query.md). This guide covers the supported
end-to-end path only — option and target wording matches what
`orchbee help` prints, and shell snippets are illustrative.

## Windows directory Workspace

Use a complete Windows development cohort from the [Windows quick start](../README.md#native-windows-quick-start). Replace the executable and existing directory paths below. PowerShell 5.1 and 7 can read JSON without jq.

```powershell
$cli = 'C:\path\to\cohort\orchbee.exe'
function Invoke-OrchbeeJson([string[]]$Words) {
    $output = & $cli @Words --format json
    if ($LASTEXITCODE -ne 0) { throw ($output -join "`n") }
    ($output -join "`n") | ConvertFrom-Json
}
$project = Invoke-OrchbeeJson -Words @('project', 'create', '--label', 'demo')
$created = Invoke-OrchbeeJson -Words @('workspace', 'create', '--project', $project.result.projectId,
    '--label', 'main', '--cwd', 'C:\existing\repo', '--env', 'DEMO=hello')
$created.result
& $cli workspace get $created.result.workspaceId --format json
& $cli tui
# Close this Workspace when finished:
& $cli workspace close $created.result.workspaceId --confirm --format json
# Or stop the whole Windows Session and all its terminals (development and test cohorts):
$stopped = Invoke-OrchbeeJson -Words @('server', 'stop', '--confirm')
& $cli operation status $stopped.result.requestId --format json
```

Check `result.workspace.result.terminal.outcome` before using the terminal: `started` confirms launch, while pending, failed, unavailable or unknown results require inspection of the returned resources. Closing the TUI does not close the Workspace. The command creates the first terminal automatically and leaves client focus unchanged. `doctor` checks the installation, settings, saved data, runtime folder and Session without activating the Session. The numbered POSIX examples below describe the Linux and macOS path.

## Windows checks

```powershell
& $cli doctor
& $cli doctor --format json
```

`doctor` is local and leaves everything unchanged: it prints a verdict, one line per check and a
command to run for a warning or failure, and exits 1 only when a check failed. `agent start` and
`agent prompt` remain available; see [runtime status and doctor](native-runtime-status.md#doctor)
and [startup](windows-agent-start.md).

## Prerequisites

- An unpackaged **development cohort** on Linux or Apple Silicon macOS, built from the repository
  root — see [macOS and Linux local startup contract](../README.md#macos-and-linux-local-startup):

  ```sh
  node scripts/stage-local-runtime.mjs --output /tmp/orchbee-native-dev
  ```

  Then run the Client the script names, `/tmp/orchbee-native-dev/ob-dev-<16 lowercase hex>`
  for this checkout's development stem. The staged cohort is four
  executables (CLI, Server, Worker, Host) that must come from one build plus
  the observation-adapters payload directory, all pinned by the manifest;
  these prerequisites apply to the Linux and macOS examples below; the Windows flow is above.
  This is not an installed product or a system service.

- `jq` on `PATH` if you follow the id-extraction snippets below; otherwise
  read the same fields from `--format json` output manually.
- Role split: `config check` and `api schema` are purely
  local (no connection, lock, or Session effect), and `doctor` adds only the Session check's handshake `query`;
  `help`, `completion`, and `--version` print fixed text without touching
  runtime state; `server start`,
  and the creating commands `workspace create`, `project create`, `worktree create` and
  `worktree open` declare activation and start the Session when it is not running; every other
  command — and the bare/`tui` entry's connect-or-activate — talks to the local Session.
- Agent rows appear when the running Session observes an Agent, on screen or through hooks an earlier
  version installed. Orchbee no longer installs provider hooks, and there is no `agent launch`; an
  Agent's installed executable is launched like any other program, through the generic `--exec`
  route in section 3.

## 1. Check local inputs and start the Session

```sh
orchbee config check   # local inputs only; exits 1 on any failed check
orchbee server start     # one 20-second budget; "started" or "already-running"
orchbee status         # the running Session's Workbench counts and processes
```

`server start` runs the same connect-or-activate sequence the TUI uses. An
interrupted or timed-out start can leave committed activation state behind;
a later invocation then answers `rejected` with a recovery-required reason.
`server stop --confirm` stops the Session, and `operation status <id>` reads the stop; a completed stop allows a later `server start`. Stop ends all terminal processes and discards the Session's in-memory state. A timeout or cancellation ends the CLI wait only: retain the request ID and query status. Use `--retry --request-id <id>` only to explicitly retry a failed Windows stop; on macOS and Linux a failed attempt ends the Session's processes by force and completes, leaving nothing to retry. The release build refuses `--confirm` and scripted stops; a person runs `server stop` in a console and types the Session name, as the [release confirmation](../README.md#release-destructive-confirmation) describes.

### Restart the Server

`server restart` hands this Session to a new Server and Worker of this build while every terminal
keeps running. A running Server whose restart keeps terminals runs the restart itself, as its
[restart helper](../../orchbee-server/README.md#restart-helper): the command names a fresh ticket
and the Client of the folder step 2 takes the new Server from, and the Server runs that Client from
its own place, outside every Job a terminal's programs run in and with the environment and
configuration location the Session started with, whichever process asked. The command then watches
the run its ticket joined through the Server's `query` answer for at most the run's longest wait
and deadline with 30 seconds to spare, writes the managed machines that run waits for as step 1
describes, and answers with the run's outcome. A Server that predates the relay, or cannot start
that Client, leaves the restart to the command. Either way the declared workflow, in phase order:

1. Wait for managed machines: when the running Server is of another version than this build and
   its `query` answer's `machine-updates` counts machines still queued or installing the version
   it follows, the command asks again once a second while any is, for at most 300 seconds, and text
   mode writes "Updating Orchbee on {n} machines…" to standard error whenever the count changes.
   A machine not finished by then is installed when it comes back. Each ask is a look at the
   Session, so a Session that changes meanwhile ends the command with nothing started: an endpoint
   found gone is `not-running`, a Server of this build that another restart or start put there
   answers `restarted`, and a Server of any other version is `busy`. The receipt's
   `machinesPending` is the count when the wait ended, or null when it did not wait. The
   150-second wait for the outcome starts after this one.
2. Reserve: holding the Session's activation lock until it answers, so that no start runs beside
   the restart, the command creates this build's Server suspended (on Windows outside the caller's
   Job), records it in the Session record as the restart's successor with a fresh ticket and activation
   identifier, then resumes it. Its arguments name the store's active version when the restart
   began, which the new Server's [move after an
   activation](../../orchbee-server/README.md#move-after-an-activation) compares with first. A
   person's restart typed in a Job that keeps its processes, as an Orchbee terminal's does on
   Windows, is refused (`job`) with nothing created, since that Job would end the new Server with
   the terminal: Update in the window, or the command outside an Orchbee terminal, runs it. Run
   from outside the store, as a window's bundled Client runs it,
   the command takes that Server from the store's folder of this version once that version is
   active, which a window's bundled Client first installs or waits for, so the Session keeps running
   from the store; otherwise from its own folder, unless that folder is a Linux AppImage's mount,
   which ends with its window: then the restart fails before it starts anything.
3. The successor checks the running Server, its connected Clients and its Terminal Hosts; asks the
   running Server to prepare (it holds new requests, records the Session exactly, releases the
   Session store and ends its Worker while every Host keeps its terminals); takes the store and
   every Host; and commits by publishing the Session record that names it and its Worker. The
   running Server then ends, and the successor binds the Session's endpoints.
4. The command succeeds once the successor answers on the Session's Client endpoint.

- Commit point: the successor's Session record publish.
- A running Server whose restart cannot keep terminals answers the `incompatible` capability
  failure before anything starts.
- A refusal (exit 3, or 4 when no Server runs) leaves nothing changed: the command removes its
  successor entry and ends the processes it names.
- No Server runs (`not-running`) only when the Session's Client endpoint is found gone twice in a
  row. On macOS, where a socket file outlives its Server, a refused connection counts as gone only
  while no Server holds the Session's lifetime lock. A Server that holds the endpoint without answering in time may still serve: before the
  restart the successor's Check asks it again, and after it the result names where the restart
  ended, never `not-running` or `open`.
- A failure (exit 9) names where the restart ended once the command has cleared its entry: `start`
  when the successor could not be started, `check` when it ended in its Check before starting its
  Worker, `takeover` when it ended later and the running Server keeps or took back the Session, and
  `open` with no Server serving the Session, after the commit or because the running Server's
  endpoint is gone too. Every terminal keeps running, and after `open` the next start brings the
  Session back. The phase comes from the successor entry the command clears, the only trace a
  successor that was ended leaves: an entry that names a Worker means the running Server may have
  held the Session.
- Run from a store version folder within ten minutes of a move, the command records the reserved
  generation's start for the
  [fallback after a failed move](../../../proposals/platform/automatic-updates.md#what-counts-and-who-records-it),
  and after `takeover` or `open` that generation's failure: the new version could not take the
  Session over or open it. A refusal, a failure in `check` and a timed-out wait count nothing.
- The fixed 150-second deadline covers the whole command after any wait for managed machines; a
  timed-out wait (exit 7) leaves the restart running.
- Ctrl+C before the successor starts, during the wait for managed machines included, ends the
  command as `cancelled` (exit 130) with nothing changed. Once the successor runs, or the Server
  runs the restart, Ctrl+C stops the wait only (exit 130); the restart continues by itself, and its
  successor or the running Server clears its entry.
- A connected Client too old to come back to a new Server by itself refuses the restart (`clients`).
- A Session whose every Terminal Host slot holds a Host, none of which runs this build's Host
  program, restarts too: the new Worker takes one of those Hosts over, whose programs the Session's
  Keeper holds. Only without a Keeper is the restart refused (`hosts-full`), because the new Worker
  would have no slot for a Host of its own; terminals on older Hosts must then end first, and
  `status server` lists them. A Session that runs no Host on this computer, as when every terminal
  runs on another machine, restarts with nothing to adopt.
- A running Server that cannot confirm the restart's successor entry in the Session record, or cannot
  open or end the successor and its Worker, refuses it as `not-recorded`; its `handover` diagnostic
  record names the check that refused.

## 2. Create a Project, Workspace, and directory

Each command prints a receipt; verify `outcome` is `committed` before
continuing — a refused or failed receipt means stop and read the failure
envelope instead of chaining ids. `jq -e` below exits nonzero on a missing
field, so `set -e` or per-step checking halts the sequence.

```sh
PROJECT=$(orchbee project create --label demo --format json | jq -er .result.projectId)
WS=$(orchbee workspace create --project "$PROJECT" --label main --format json | jq -er .result.workspaceId)
# Replace with an existing absolute project directory on this machine:
DIR=$(orchbee workspace set-directory "$WS" --path /absolute/path/to/existing-repo --format json | jq -er .result.directoryId)
```

A target is an exact 32-hex id or an exact case-sensitive label; ambiguous
labels are refused with candidates. `--path` is a literal absolute local-platform
path — the CLI never expands `~`/`$`, creates, or probes it; the Server
probes authoritatively and rejects a Workspace that already has a
directory. `set-directory` returns `result.directoryId` (plus
`workerId`): a Workbench identity, not the path.

## 3. Launch a terminal

```sh
CREATED=$(orchbee tab create --workspace "$WS" --label shell --format json)
TAB=$(printf '%s' "$CREATED" | jq -er .result.tabId)
PANEL=$(printf '%s' "$CREATED" | jq -er .result.panelId)
```

`workspace create` reports the same identities at the top of `result`.

Add `--exec /abs/path [--arg v]...`
to replace the default shell for that one request — repeat `--arg` once
per verbatim argument, with no shell splitting; this is also how an
installed provider executable is launched, with whatever arguments that
program already accepts. Add `--close-on-exit` when the Panel should close after
the program exits with code 0, as a shell's Panel does; another exit keeps its output. Use `--workspace` for the exact Workspace, or `panel split <panel-id> --direction right ...` for a sibling panel; both accept the same `--exec`/`--arg` selection.

## 4. Read, wait, and send input

`terminal read`, `wait-output`, `send`, and `run` take the Panel ID and act on that Panel's
terminal. Other terminal commands name the terminal itself; `terminal list` rows carry
`boundTo.tabId`, `boundTo.panelId`, `boundTo.presentationId`, the Tab's `tabLabel`, the Panel's
`panelPosition` (its side in each split, outermost first), and `caller`, true only on the row of
the terminal the command runs in:

```sh
TERM_ID=$(orchbee terminal list --format json | jq -er --arg tab "$TAB" \
  '.result.terminals[] | select(.boundTo.tabId == $tab) | .terminalId')
# The first terminal on the right side of the caller's own Tab
RIGHT_ID=$(orchbee terminal list --format json | jq -er '.result.terminals
  | (.[] | select(.caller) | .boundTo.tabId) as $tab
  | first(.[] | select(.boundTo.tabId == $tab and .panelPosition[0] == "right"))
  | .terminalId')
```

A deterministic send-then-wait pair — the `wait-output` text is the one
the previous `send` provably produced:

```sh
orchbee terminal send "$PANEL" --text 'echo READY-MARKER' --enter
orchbee terminal wait-output "$PANEL" --match 'READY-MARKER' --timeout 30000
```

In any shell, including an SSH session or cmd, `run --capture` returns one command's own output
and exit status. Orchbee wraps the command in unique markers, so write it in the target shell's
own syntax and name that syntax with `--shell`:

```sh
orchbee terminal run "$PANEL" 'grep -c "$USER" /etc/passwd' --capture --shell posix --format json | jq '.result.capture'
orchbee terminal run "$PANEL" --file check.sh --capture --shell posix --timeout 120000 --format json
```

`result.capture.exitCode` is the command's status and `output` its screen text between the
markers; the CLI exits `1` when that status is nonzero. On timeout (`7`) the command keeps
running: wait for `[orchbee end <runId>]` with `wait-output` instead of running it again.

Independent reads and the remaining send forms:

```sh
orchbee terminal read "$PANEL" --source visible                    # visible frame
orchbee terminal read "$PANEL" --source recent --lines 50          # recent physical lines
orchbee terminal read "$PANEL" --source recent-unwrapped --lines 20 # last 20 logical lines
orchbee terminal wait-output "$PANEL" --regex 'build (ok|FAILED)'  # alternate search
orchbee terminal send "$PANEL" --key ctrl+c
printf 'make test\n' | orchbee terminal send "$PANEL" --stdin --enter
orchbee terminal send "$PANEL" --file input.txt --enter
```

To write to an Agent, use [`agent send`](#6-work-with-agents) instead.

`send` submits one input sequence from exactly one source family: literal
`--text`, repeatable `--key`, a regular `--file`, or `--stdin`. Stdin accepts
redirected regular files and pipes, including Windows pipes. Text is limited
to 4096 UTF-8 bytes; file/stdin preserves raw bytes up to 1 MiB. These limits
include a folded `--enter` carriage return. File/stdin with `--paste` accepts
256 KiB of content and an optional separate Enter record. Keys accept named
keys and modifier combinations, with at most 64 records per sequence.
One absolute five-second deadline covers source acquisition and delivery.
`wait-output` exits `0` on match, `7` on timeout, `130` on cancellation.
An unknown send outcome (exit `8`) may already have delivered input; inspect
the terminal before another action. Partial input and cleanup outcomes are
reported independently. Use `orchbee --skill` for the embedded Agent guide.

## 5. Inspect worktrees

```sh
orchbee worktree list --directory "$DIR"
```

`--directory` takes the strict nonzero 32-lowercase-hex Workbench directory
id from `set-directory` or `workspace get` — never a path or label. The
listing is read-only: it never creates, moves, locks, or prunes a worktree.
Branch names keep their full `refs/heads/…` form; an all-zero `head` is an
unborn repository and `null` marks the bare entry.

A feature that touches two repositories gets one branch in both, in one folder and one
Workspace, and is removed in one step once it is merged:

```sh
orchbee repository list                     # names, checkouts and newest branches
orchbee worktree create --branch login --repository shop --repository api:develop
orchbee worktree create --into-workspace login --repository docs
orchbee worktree remove --workspace login --confirm --delete-branch
```

A Workspace that is closed instead leaves its files on disk. `workspace create --cwd <folder>` opens
them again, and `worktree remove --path <folder> --confirm` deletes them.

## 6. Work with Agents

An Agent that leads others starts them with a name and a task, writes to them, and waits until they
have finished. None of these commands changes a provider's configuration:

```sh
orchbee agent start claude --name ada --task "Find where the login fails"
orchbee agent start codex --name ben --machine <machine> --cwd <dir> --task "Run the tests there"
orchbee agent send ben "Skip the slow ones"
orchbee agent wait ada ben                  # until both have finished, or one asks something
orchbee agent read ada --lines 300          # what else its terminal shows
```

`<agent>` is the Agent's name, which is the title of its terminal; its `panel:` or `terminal:`
handle; or its program, such as `codex`, where only one Agent runs it. `agent list` shows all
three. The Agents may run in any Project, Workspace, Tab, Panel or child terminal of the Session,
and on any of its computers; the commands are the same everywhere, for the Agent that was started
too. A message says who wrote it and how to answer, so an answer arrives as a message as well. The
wait prints the whole last answer of an Agent that the caller started, on any of these computers.

What one Agent does shows without waiting:

```sh
orchbee agent list                          # live sessions only
orchbee agent list --include-ended --limit 20
orchbee agent get <agent>
orchbee agent get <agent> --format json     # adds how status/freshness were derived
```

A page's `nextCursor` token continues with `--cursor`. These reads submit no Workbench mutation and
no provider command, and an ended session stays queryable only while the Session retains it. A
terminal binding that has closed is not navigable.

## 7. Close cleanly

```sh
orchbee tab close "$TAB" --confirm          # accepted; the Session finishes async
orchbee panel close <panel-id> --confirm
orchbee workspace close "$WS" --confirm     # closes the whole context's terminals
```

`--confirm` is required. An `accepted` receipt carries `closeRequestId`
while the Session completes the close asynchronously. `workspace close` reuses
the same lifecycle at the Workspace's context scope, removes the Workspace
and its terminal context after cleanup, and preserves its checkout,
branch, and directories. A close the Session refuses `terminal-busy`, because a wider close such as
its Tab's ends the same terminals already or because one of them is still starting, is submitted again
until it goes ahead, for as long as `--timeout` allows, or for 30 seconds. When the other close takes
its target along meanwhile, the receipt says `unchanged`. The retained operation stays answerable by
its close request ID even after the Workspace leaves the active projection:

```sh
orchbee operation status <close-request-id>
orchbee operation resume <close-request-id> --generation <n> --confirm
```

`operation status` reports the scope lifecycle, ending in a `closed`
tombstone revision; `operation resume` opens one
fresh attempt window only on a resumable retained operation — a stale
`--generation` answers `rejected`/`stale-generation`, and unknown outcomes
are non-resumable. Closing tabs does not
stop the Session, and nothing in this guide deletes runtime state.

## JSON and automation notes

- `--format json` selects the machine envelope on the commands that accept
  it — the families above, `status`, `server start`, and `config check`;
  `help`, `completion`, and `--version` do not take it. A failure envelope
  likewise needs an explicit `--format json` for its stdout document.
- u64 fields serialize as decimal strings (for example `"revision": "9"`).
- For every target rule, source bound, deadline, and exit class, the
  authoritative reference is [native CLI query](native-cli-query.md) and
  `orchbee help <family> <command>`.

The provider hook writers, Cursor's included, are dormant in this release; see the [Windows integration contract](windows-agent-integrations.md).
