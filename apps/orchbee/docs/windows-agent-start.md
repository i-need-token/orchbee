# Agent startup

`agent start` starts one provider command on a running Session, in a new Tab, a new split, a new
child terminal or an existing Panel's idle shell. A new terminal's shell can run the exact catalog
command as its first command; otherwise the command is typed once at the confirmed prompt. After a
short [early check](#workflow-and-invariants) the Agent is observed exactly like one the person
typed by hand, and its row shows it [opening](../../orchbee-server/docs/agent-screen-model.md#opening)
until its screen is recognised. The command can also give the Agent a
[name and its first task](#name-and-task). It does not activate a Session, install providers,
inspect or require an Agent integration, or infer readiness from process creation.

The typed workflow keeps a second, dormant form that no Client uses in this release: a start that
reserves a canonical name composes the Server's bounded name reservation with process inspection
and canonical Agent observations, or the Panel's observed Agent while no canonical Session has
reported. Below, a _named start_ is that form. The command's `--name` gives a title, reserves
nothing and is not a named start.

## Invocation and prerequisites

```text
orchbee agent start <program> [--name <name>] [--task <text> | --task-file <path>]
    [--new-tab | --here | --split right|down | --child] [--panel <id> | --current]
    [--machine <machine>] [--cwd <path|follow|home|current|workspace>] [--focus | --no-focus]
    [--client <id>] [--wait-ready] [--timeout <ms>] [--format text|json] [-- <args>...]
```

The positional `<program>` is the command that starts a provider, such as `claude`, `codex` or
`agy`, or its canonical provider ID; both come from the runtime recognition registry, whose other
aliases are not accepted. `--provider` is not an `agent start` option, and any other word before
`--` is refused, so it never reaches the Agent. Help lists the commands. A Session whose Server does
not list `agent-provider-doubao` does not know `doubao`, so a start of it there is refused with an
`incompatible` cause `agent-provider-doubao` (exit 6) before any effect.

The place is relative to a reference Panel, named by `--panel`, by `--current`, or, with neither,
by valid caller context; `--panel` and `--current` conflict, and there is no Client-selection
fallback. `--new-tab`, the default, opens a new Tab in the reference Panel's Area of Tabs;
`--split right|down` splits the reference Panel; `--child` opens a new child terminal in it;
`--here` types into the reference Panel's own idle shell. `--child` and `--here` need a reference
Panel that holds exactly one terminal, as every Panel target for a terminal does. The place flags are mutually exclusive, and `--here` rejects `--cwd`, `--focus`, `--no-focus`, and
`--client` as usage errors. `--here` aimed at the caller's own Panel, whose
shell is running the command, is refused with `own-panel` (exit 2) before any effect: from the
caller context alone when `--panel` is absent, or once the Snapshot resolves an explicit `--panel`
to the caller's Panel. A new terminal runs on the machine `--machine` names or, without it, on the
one the start itself runs on, because an Agent on another machine than its Workspace has its files
there. Beside a Panel `--panel` names, it runs where any new terminal in that place runs: a Tab on
its Workspace's machine, a split on its Tab's, and a child terminal on the main terminal's. `--here`
conflicts with `--machine`, because its shell already runs somewhere. Nothing reads which Agents
another machine has installed, so a program that is missing there is reported by the start itself.
The target is the chosen Panel's main terminal, or with `--child` the new child terminal. For
`--new-tab`, `--split` and `--child`, `--cwd` sets the initial working directory or directory
policy (`follow`, `home`, `current`, `workspace`) before creation instead of the Workspace default;
an Agent on the machine the start runs on, where the Workspace is on another, starts by default in
the start's own folder,
and `--focus` resolves one ready Client before creation, then focuses the created Panel, or shows
the new child terminal in its Panel, afterward (`--no-focus` keeps the current selection and is the
default). An Agent often starts others while no window shows its own Panel, so a start without
`--client` that finds no one ready Client goes on, and `result.focus` names the stage
`client-selection`; a `--client` that is not ready refuses the start before any effect. A Session that
does not list `terminal-focus` refuses `--child --focus`, and one that does not list
`child-terminal-actions` refuses a `--child` start whose shell would run the Agent first; both are
`place-failed` with an `incompatible` cause (exit 6) before any effect. `--client <id>` names the Client explicitly, with the selection rules of `tab create`;
it needs `--focus`, and without `--focus` the start is refused as a usage error.

Agent arguments follow `--`. Repeated `--arg=<value>` is an alternative to trailing arguments;
mixing both forms is refused. Empty arguments are retained, control characters are refused, and the
command line this platform's shells read must fit 8000 bytes: the [Windows line](#windows-argument-boundary),
or the [quoted words](#typed-start-in-zsh-bash-and-fish) on macOS and Linux.

Every start passes the person's launch settings for the provider, `agents.launch.<provider>.arguments`
and `agents.launch.<provider>.yolo`. The Server adds them to a start it delivers. A typed start reads
them from the Session once the shell is seen idle, and types nothing when they cannot be read. They
precede the start's own arguments, which win: an option the start gives replaces the same option of
the settings with its value, since Codex refuses one given twice, while options that add up, such as
`--config` and `--add-dir`, stay in both; a permission or sandbox option of the start turns the
unattended-approvals setting off. The 8000 bytes hold for the whole line.

Qoder CLI's edition for China has a command of its own, `qoderclicn`. Where the Session's machine has
only that edition, every start runs it: the Server names it in a start it delivers, and a typed start
reads it from the Session's [Agent catalog](../../orchbee-server/README.md#agent-catalog) after the
launch settings. Either start first asks for the lookup that an opened picker asks for, and waits for
it, up to five seconds, only while the last one found neither edition, so one installed since then
runs too. A Session that does not answer, and a terminal on another machine, whose Agents nothing
looks up, get `qoder`.

### Name and task

`--name` gives the Agent's terminal that title, which is [the Agent's name](native-cli-query.md#physical-agent-inspection)
for the other Agent commands. It has 1 to 32 letters or digits of any script, `-`, `_` and `.`, and
starts with a letter or digit, so no shell changes it. A name a running Agent already has is refused
as `name-in-use` (exit 3) before any effect. Two starts at the same moment can both pass that check;
the name is then ambiguous and each Agent keeps its handle. The Panel takes the title once the
Agent was started in it, and with a task once the Agent has the task: `agent send` waits for a name
that no Agent has yet, so a message from an Agent that was told the name comes after the task. A
child terminal takes its title only from the request that creates it, so a message can reach its
Agent before the task does. A new Panel takes the title when a later step fails too, and nothing else
changes the title of a terminal that exists. A terminal that did not take its title does not fail
the start: `name` is null and the text names the Agent by its handle.

`--task` or `--task-file` is the Agent's first message, up to 256 KiB less 4096 bytes; it is read
before anything is created. The start then waits as `--wait-ready` does and submits the message once
through the [prompt workflow](native-cli-query.md#agent-prompt-submission), with the first line that
`agent send` puts in front of a [message from an Agent](native-cli-query.md#messages-between-agents).
The task's delivery keeps the last 30 seconds of the deadline, or half of what is left when that is
less. A task that was submitted without the Agent being seen to act on it is `reply-not-confirmed`
(exit 8) with `task` `unconfirmed`, and is never sent again. In every other failure `task` is
`not-given`, and `agent send` can give it once the Agent is ready. When the Agent runs and only the
submission of its task failed, the reason is `task-not-delivered` and `cause` names that failure.

A start that an Agent runs also tells the Session which Agent that is, once the new one has its task
or runs, so that [its waits](native-cli-query.md#waiting-for-agents) give it the last answer of the
Agent it started. A Session that cannot be told does not fail the start; those waits then show the
Agent's screen.

A new Tab, split or child terminal is created with the TUI's Server operations, `tab.create`,
`panel.split` or `panel.create-terminal`, under one stale-view-retried request identity. A start
with no arguments is exactly the catalog command: the creation carries its `agentStart`
(a child terminal's in its target, the others' in `options`) and the new shell runs the Agent as
its [first command](#start-as-the-shells-first-command); the CLI returns once the new terminal exists
and that shell is confirmed managed PowerShell, managed zsh, bash or fish, or a cmd the Host marks, and
answers any other shell with the not-idle refusal at once. A start with arguments
creates a plain shell and types the workflow once at its first confirmed prompt, in the syntax of
the shell that terminal's Host launched, on whichever machine it runs; a named start
keeps the reservation and readiness wait. While the new
terminal is unbound or its shell is not idle, the CLI only reads again, every 250 ms until two
seconds before the deadline. A submission the [prompt gate](#prompt-gated-input) refused typed
nothing and is this workflow's stale-base refusal: it is attempted again under a fresh request
identity for up to 30 seconds, because a shell that still runs its profile redraws its prompt for
seconds, and never past the deadline. For `--here`, when the prompt gate reports `unmarked` (no
initial primary prompt mark has arrived yet since launch), it retries every 250 ms for up to 10
seconds within the same deadline; `busy`, `not-shell`, and other non-idle states on `--here` still
refuse immediately without retry. A refused creation reports `place-failed` with the Server's reason;
a Panel or child terminal created before a later step fails stays open, and the outcome names it:
`createdPanelId`, or `createdChild` with the Panel that holds it and its `presentationId`. A focus that does
not switch the Client does not fail the start: `result.focus`, or `details.focus` on failure, names
the stage, the typed reason, and the Client's answer when one came back. Three focus failures do fail
the start: a lost transport (exit 5), a cancelled focus, and an expired one. The outcome still names
the Panel created before them, which stays open.

Agent integrations are not offered in this release, so starting never inspects one and never refuses because one is missing: neither the CLI nor the TUI runs a provider command or reads provider configuration before it types. On success the text result
is one outcome line that names the Agent, the place, the machine where it is not the caller's, and
the Panel by the handle `agent list` prints, such as
`Started Codex as ada in a new Tab (panel:0x36).`, while JSON keeps the canonical `panelId`; then
the next command, which names the Agent by its name or else by its handle: `agent wait` after a
task or arguments, which may hold one, and `agent send` otherwise. A start in a child terminal also
names that terminal by its handle, such as `terminal:0x2a`, and JSON adds its canonical
`terminalId`. `--wait-ready` keeps the start until the Agent takes a prompt,
under the same deadline and signal span: it looks every 250 ms while the terminal shows no
recognized Agent, succeeds once the Agent is idle or done with a first turn its arguments asked
for, refuses a blocked Agent as `agent-blocked`, and reports `start-deadline` when the deadline
passes first, whichever step that cuts short. While no Agent is shown it also looks for the start's
end. A shell without another process for 3000 ms is `agent-exited` when a process of the provider ran,
and `command-not-found` when none did and this start typed the command, unless the shell
[reports that command as running](#workflow-and-invariants). When the Server gave the new
shell its command, an idle shell without the Agent may still be running its profile, so that start
ends with the Server's own [finding](../../orchbee-server/docs/agent-start-delivery.md) instead. A
failure that left something in the terminal prints the end of its screen, so that what the Agent or
the shell shows there needs no second command; JSON does not carry it.

The [Start Agent picker](start-agent-picker.md) lists from the Session's
[Agent catalog](../../orchbee-server/README.md#agent-catalog), which the Server keeps from its
Worker's [Agent probe](../../orchbee-worker/README.md#agent-probe-job); the Client looks at no
`PATH` of its own and runs no lookup process. Each opening of the picker asks the Server to look
again. Found means found on the `PATH` a new shell on the Session's machine starts with: on
Windows before its profile runs, on macOS and Linux after an interactive login shell's startup files have
run. Either is a hint, never proof: a provider listed as not found still starts, and once
it runs the Server lists it as found. Cursor starts and is checked with the `cursor-agent` alias
from its [CLI installation](https://prod.cursor.com/docs/cli/installation). Grok can supply its
own `agent` on the same machine. The catalog skips checks for generic commands such as Snow CLI's
`snow`. The picker shows "can't check" for these providers and starts them with their catalog
command. The picker lists each provider by its product name, has
no name field, and after current-draw admission passes the focused Panel ID, or the first Panel of
a Tab it created, to the same single-submit owner. No caller context environment variable or
subprocess adapter is introduced.

The picker's background task calls the app-private typed workflow directly. A start without a name
runs under one 20000 ms deadline covering admission, the single send and the early check; a named
start runs under one 300000 ms deadline, including time for interactive trust and sign-in prompts.
Choosing a provider closes the picker and restores terminal input on the same frame; nothing in
the TUI cancels an accepted start, and Session teardown wakes and joins every bounded owner. Every
completion carries its generation and Panel target, so an old result cannot settle another target.
Each start guards only its own Panel, so a start still running or unknown in another Panel never
blocks a new one; a guarded focused Panel makes the picker open the Agent in a new Tab. A refusal
that typed nothing in an existing Panel starts in a new Tab instead. A start guards its Panel while its
workflow runs and, after an unknown result, until the workflow deadline; observing the shell prompt
again (`command-not-found`, `agent-exited` or `launch-command-failed`) ends the guard at once.
Unknown reservation or input effects remain visible as unknown and are never replayed. A named
start whose fully accepted command's readiness wait expires is labeled unconfirmed, with
instructions to check the terminal; its deadline has passed, so the Panel may start again, and
[prompt-gated input](#prompt-gated-input) types nothing into an Agent that is still running.
For a named start, pinned canonical attention requests update a non-capturing notice while the
background workflow keeps observing within its original deadline. Clearing attention can complete the
same reservation; it never submits again. The CLI retains its existing blocked-start refusal. The picker does not install Agents or
change integration/default configuration. When the lookup finds nothing, every provider remains
startable from the not-found group without claiming that any was detected. Cancellation wakes
process sampling and the single send exchange, but a best-effort reservation release of at most one
second can still delay teardown; cancellation is not instantaneous.

The terminal's root must be a shell the Host itself launched with prompt marks: managed
PowerShell or pwsh, interactive cmd, or managed zsh, bash or fish, as the `launchKind` of the Host's
process sample records.
Startup never reads the root's command line. Any other root, running commands, missing process
details and additional processes other than known console infrastructure refuse startup with
`terminal-not-idle`. Unmanaged PowerShell and cmd started with `/Q` or under `echo off` show no
marked prompt, so they cannot start an Agent. A sample without a launch kind comes from a Host
that predates the prompt gate and refuses as `terminal-too-old`. The rest of this strict
idle-shell rule is `idle_shell_only` in `orchbee-agent-observation-protocol`; the Server's
[Agent session resume](../../orchbee-server/docs/agent-session-resume.md#delivery) applies it, the
run prefix and records before it types a resume command into a restored shell. Canonical
readiness needs a provider integration, which this release does not offer; [Windows integrations](windows-agent-integrations.md) records the dormant engine and each provider's identity/state limits. Recognizing an executable does not
establish hook coverage or verify a provider's own interactive UI.

### Prompt-gated input

The start line is an idle-prompt send: the terminal's Host types it only while the root shell
waits at a fresh, empty, marked prompt, and otherwise refuses with `prompt-unconfirmed`, having
typed nothing. A named start then releases its name, so starting again is safe. A prompt younger
than the Host's 100 ms quiet period refuses as `settling`; the workflow waits that period on its
own thread, which holds no shared channel and wakes on cancellation, and asks again, after each
`settling`, until no quiet period fits before the step's deadline. A slow console host can deliver
a prompt's marks late, so one retry is not enough. The Client sends the line only when the
Session's handshake listed `prompt-gated-input`, checked before any sample or reservation, and
never falls back to an ungated send; `orchbee terminal send` and `orchbee terminal run` stay
ungated.

| Refusal                                                           | TUI short form                                    | CLI document and exit code                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------- |
| Preflight idle-shell refusal, or the Host's `busy` or `not-shell` | Nothing was typed: shell not at an empty prompt   | `rejected`, `reason: "terminal-not-idle"`, `3`                             |
| The Host's `unmarked`                                             | Nothing was typed: no marked prompt yet           | `rejected`, `reason: "prompt-unconfirmed"`, `promptState: "unmarked"`, `3` |
| Any other Host prompt state, including `settling` at the deadline | Nothing was typed: shell not at an empty prompt   | `rejected`, `reason: "prompt-unconfirmed"`, `promptState`, `3`             |
| The Session's handshake lacks `prompt-gated-input`                | Nothing was typed: Session too old                | `incompatible`, cause `stage: "capability"`, `session-too-old`, `6`        |
| The Host lacks the gate or reports no launch kind                 | Nothing was typed: terminal from an older Orchbee | `incompatible`, cause `stage: "capability"`, `terminal-too-old`, `6`       |

The TUI and stderr text say what to do next; the JSON carries only the reason. The TUI's
not-at-prompt text and the CLI's `prompt-unconfirmed` text other than `unmarked` say to finish the
running program, or clear the line and press Enter for a new prompt. Input typed after a prompt
blocks typing until the shell's next prompt, so the person clears the line and presses Enter. The
TUI status line shows its full text when it fits and otherwise the short form above, in
the same locale; every other start notice also has a short form under 60 columns. A capability refusal has `details.reason` `startup-failed` with the shared
[capability failure](../../../docs/cli/output.md) as its `cause`.

The fixed Windows launch names for canonical `cursor`, `qodercli` and `minimax-code` are `cursor-agent`,
`qoder` and `mcode`, matching their current native installations. Command Code starts as
`command-code`, never as its package's `cmd` command, which names the system command processor.
Historical and sibling names remain recognition aliases; startup does not fall back to them, apart
from [Qoder CLI's edition for China](#invocation-and-prerequisites).

OpenClaw opens its interactive session through a subcommand rather than its bare command: `openclaw
chat`. The closed provider table in `agent_provider::launch_arguments()` holds that fixed word,
never caller text; the short argument-free form appends it after the command, and caller arguments
follow it in the literal wrapper. Process recognition requires the same subcommand: its bare command
stays unclassified. An absent current executable follows the existing startup failure workflow.
Name-based process recognition alone is heuristic: an observed start also needs the Server's
published run and published Agent state. References: [Cursor
installation](https://cursor.com/docs/cli/installation) and [Qoder
installation](https://docs.qoder.com/cli/installation).

### Launch-time conversation ids

Grok, Gemini, Qwen Code, Copilot and Pi open a new conversation under an id the caller chooses,
`--session-id <uuid>`. A start of one of them, from the TUI or `orchbee agent start`, passes a
fresh id that way so the Server can [resume the conversation](../../orchbee-server/docs/agent-session-resume.md#command-line)
after a restart without a hook:

- The id is a version-4 UUID in lowercase hyphenated form, from 16 bytes of operating-system
  entropy, made once per start. Without entropy the start goes ahead without an id.
- `agent_provider::launch_session_option()` names the option beside the fixed launch words. It
  follows them and precedes the launch settings and the caller's arguments.
- Settings or caller arguments that already choose a conversation add no id: the session option itself, with or
  without `=`, a resume, a continue of the latest conversation, a fork, or none at all (Grok `-s`,
  `--session-id`, `-r`, `--resume`, `-c`, `--continue`, `--load`, `--fork-session`; Gemini
  `--session-id`, `-r`, `--resume`; Qwen Code adds `-c`, `--continue`; Copilot `--session-id`,
  `-r`, `--resume`, `--continue`; Pi `--session-id`, `--session`, `-r`, `--resume`, `-c`,
  `--continue`, `--no-session`). Words after `--` are not options.
- Orchbee keeps no copy of the id. The Server reads it back from the Agent process's own command
  line, the same way it reads one the person typed.
- Claude Code gets no id: its own run table follows the conversation it holds, which a launch id
  would not. The other providers document no launch-time id.
- The command budget check reserves room for an id before admission, so a start that fits never
  fails later for the id it adds.
- A start in a new Tab, split or Worktree gets its id from the Server, which composes the first
  command below; the same rules apply, since such a start has no caller arguments.

### Start as the shell's first command

A picker start in a new Tab, split or Worktree types nothing, nor does a CLI start in a new Tab,
split or child terminal without arguments. The Client sends the ordinary
`tab.create`, or the split keys' `panel.split` of the focused Panel, with `options.agentStart`, or
the New Worktree form's create with `agentStart`, the provider's canonical id from the closed
startable Agent catalog; no request carries command text. A Worktree create hands the id to the
launch of its new Workspace's first shell; a reused Workspace starts nothing. The Server resolves the catalog's command name and fixed arguments,
adds a fresh launch-time conversation id where the provider takes one, and attaches the command to
the authorized launch. The Worker passes it to managed PowerShell through `ORCHBEE_AGENT_START`, and
the managed startup's last step clears that variable, writes the run's start marker under a fresh run
token, and runs exactly the line a typed start would:

```text
& (Get-Command '<command>' -ErrorAction Stop | Select-Object -First 1) '<argument>' ...
```

The command name resolves as a line the person types resolves it: the startup runs after their
profile, so their own alias or function of that name runs first, as their `agy` that starts agy
through a local proxy does, and an application or script on the search path otherwise. The shell is
the Panel's process and the Agent its first command, so the process tree, command line, recognition
and resume evidence match a typed start's; a function runs inside the shell, so the program it
starts is the shell's own child. The person is left at the same shell when the Agent exits. A
command that is not found ends only the startup script: the shell's own error stays visible above
its first prompt and the shell keeps working. Where `agy` stands for Antigravity itself, the managed
startup has made it a program of Orchbee's before the line runs, which starts Antigravity so that it
[hands over its account's limits](../../orchbee-worker/README.md#antigravitys-limits).

On macOS and Linux, managed zsh, bash and fish take the same variable. The Worker writes the start's
tokens as the same [quoted words](#typed-start-in-zsh-bash-and-fish) a typed start uses, and the managed
startup runs that line once before the first prompt, after the person's startup files, with its own
start marker and run token. The line runs as a typed line would, so the person's own alias or
function of the program's name runs, as in PowerShell.

Every other shell starts without the command; the Worker also removes the variable so a value
inherited from its environment never runs. The Server
[delivers the start](../../orchbee-server/docs/agent-start-delivery.md) of every creation that
carried one, and no Client types it. Per the Host's `launchKind`, managed PowerShell, zsh, bash and
fish get nothing typed, only an early check of at most 10000 ms from the start's acceptance, which
also covers the shell's own startup and ends as soon as the shell marks the command's end. A cmd the
Host marks gets the bare line typed once at its first confirmed prompt within a 30000 ms deadline,
then a 3000 ms early check. A command still running at the end of its check with no Agent process
seen is watched on until the Agent appears or the command is over, up to 180000 ms from the start's
acceptance, or for as long as the start's first message waits. Any other shell, such as a custom
launch profile, gets nothing typed. A start that did not happen publishes a one-shot
`agentStartFailure` on the Presentation: `not-found`, `exited`, `unsupported-shell`,
`prompt-unconfirmed` or `terminal-too-old`. Such a start reserves nothing and offers no name.

When the Tab's creation or the split commits, the CLI reads the new Panel's shell. Managed
PowerShell, managed zsh, bash or fish and a marked cmd count as launched; any other shell answers the not-idle refusal without
the settling retry, since nothing will be typed into it. The TUI reads nothing and runs no early
check for a new Panel: its start notices come from that `agentStartFailure` fact, shown once as the
[Start Agent picker](start-agent-picker.md) describes.

### Typed start in zsh, bash and fish

A start typed into an existing managed zsh, bash or fish, or into a new Panel's shell because it has
arguments, follows the Host's `launchKind`, not the Client's platform. The line is the
provider's command, its fixed words, a [launch-time id](#launch-time-conversation-ids) where it
takes one, then the launch settings and the caller's arguments, written by `orchbee_local_runtime::posix_command_line`: a
word of only `[A-Za-z0-9._/:,+@%=-]` stays as it is unless it starts with `=`, which zsh would
expand to a command's path, or with `%`, as fish expands `%self`, and every other word, the empty
word included, is single-quoted with each `'` written as `'\''`. fish alone reads an escape inside
single quotes, a backslash before a quote or another backslash, so a backslash there or at the
word's end is written as `'\\'`. zsh, bash, `sh` and fish read every word back literally. No Right
keystroke precedes Enter. The line carries the [run prefix](#launch-receipt) `: orchbee-run:<token>; `, so the receipt, the
history rule and the typed-run identity work as they do for managed PowerShell.

## Workflow and invariants

1. Validate and quote all arguments before admission. Resolve and pin the primary terminal and
   observe its shell identity. A named start reserves the name against its exact native binding,
   then rechecks the physical terminal, Host epoch and shell PID/creation identity.
2. Submit one literal paste plus Enter as one [prompt-gated](#prompt-gated-input) line;
   PowerShell adds Right before Enter to flush paste handling.
3. A start without a name ends with its early check, sampling the terminal's processes for up to
   3000 ms after submission. A shell alone in its terminal after a process of the requested
   provider appeared reports `agent-exited`; one alone there at 3000 ms without one reports
   `command-not-found`. A shell that runs a function or looks for a program is alone there too, so
   managed PowerShell, zsh, bash and fish, which mark the line's command when it starts and ends, must
   also have marked its end. Otherwise the shell still runs something, or the sample can no
   longer be read, and the start is sent: from then on the Server observes the Agent like one
   typed by hand. An Agent that exits before the first sample, about 100 ms after submission,
   reports `command-not-found`; the Panel's output tells the two apart. Steps 4 to 6 apply only
   to a named start.
4. Inspect the same reservation and terminal. The Server excludes unchanged preexisting
   observations and ambiguous candidates. The CLI also requires the expected running provider,
   which the [launch receipt](#launch-receipt) and the Server identity result can refute early.
5. Complete only for the pinned live session with fresh idle/completed state and no pending
   attention, at least 3000 ms after submission and the Server's reservation settling period.
   The Server rechecks and atomically binds the name while removing the reservation.
6. Observation also confirms, whichever comes first: while no canonical candidate exists, the
   Server's published run names the requested provider and the Panel's published Agent state for
   the reserved Terminal generation is idle or blocked and names the same provider. Locally it
   waits 3000 ms after submission: Windows withdrew the
   [Agent observation channel](../../../crates/agent-integration-writer/README.md#windows-observation-channel-withdrawn),
   so no local hook can bind the name. For a remote origin, whose integrations this Client
   cannot see, it waits 10000 ms, so a hook there can bind the name first. Observation binds no
   name: the workflow releases the reservation and reports the Agent started. The CLI keeps its
   blocked-start rule and refuses a blocked state as `agent-blocked`; the TUI accepts it.
   Session resume on Windows needs a session the published run's own process names: its Agent's
   run table entry, else the conversation id bound on its command line, such as a
   [launch-time id](#launch-time-conversation-ids), else the sole session its Agent's store holds
   for the run's directory
   ([Agent session resume](../../orchbee-server/docs/agent-session-resume.md#process-source)).

The default total deadline is 30000 ms, or 90000 ms with a task, with 3001–300000 admitted. Each I/O step is bounded
by five seconds and the remaining original budget; in the CLI a
[connection to the Session](native-cli-query.md#query-state-machine-and-budgets) has twenty.
Cancellation stops observation; name
release may use at most one second of that original budget. No operation renews the deadline.
Server TTL starts at reserve acceptance, so transport delay can make it outlast the CLI's
deadline. Exact expiry, replacement, retirement and disposal remove the reservation.

A changed or temporarily unavailable Host process sample is polled again under the same
original deadline. Only these two typed sampling outcomes are retried; permanent Host
refusals and transport failures stop the workflow. No input or reservation mutation is replayed.
If a read exhausts the total startup deadline, the result is timeout even when that read's
transport reports a closed connection. Its cause and the accepted input receipt remain visible;
an unconfirmed mutation still reports outcome unknown.

A process sample is a preflight, not an atomic input lease. The Host's prompt gate decides when
it types, against its own screen state and input queue, so user input and independent sends that
leave the shell busy or its line nonempty refuse the start instead of racing it. Canonical hooks,
matching process identity and observation baselines provide bounded local evidence, not causal
authentication of a provider or a newly launched session.

## Launch receipt

A named start's Reserve also returns a Server-minted run token: a nonzero, never-reused 32-digit
lowercase hexadecimal value. When the Host's launch kind is managed PowerShell, Agent
start prefixes its one submitted line with `<#orchbee-run:<token>#> `; for managed zsh, bash or fish it
prefixes `: orchbee-run:<token>; `, a no-op command that names the token. A start without a name has
no reservation: its line carries a prefix with a token the Client mints from OS entropy, only so
that the line stays out of the person's history, and its early check reads the shell's prompt
instead of a receipt. The verified reader
wrapper strips that prefix, exports the token as `ORCHBEE_RUN_TOKEN` to that command only, and
echoes it in the start and finish markers; the prompt removes the variable when the command
returns. The prefixed line enters neither PSReadLine history (memory, saved file or Up-arrow
recall) nor `Get-History`. An interactive PowerShell whose own prompt shows the marks without the
managed wrapper reads the prefix as a comment, runs the command unchanged and keeps the line in its
own history. Managed zsh, bash and fish strip or recognise their prefix the same way, run the command
with the token, echo it in the marks and keep neither form in their history; one of them without
the managed startup runs the no-op, then the command unchanged. cmd receives no prefix; its console
line history keeps the short provider command, because removing one entry would reset the user's
whole doskey history.

The Server latches each reservation's receipt from its sampler's latest frame of the same Host
Terminal: `awaiting`, `started`, then `finished` with PowerShell's `$?` or the POSIX shell's exit
status (zero is success). Inspect returns it as
`receipt`. A finished receipt ends startup at once: `$?` false reports `launch-command-failed`,
for example when the provider is not found, and true reports `agent-exited`. Without a receipt,
the idle-shell check after 3000 ms still reports `agent-exited`.

After each process sample, startup reads the Server's identity result and run anchor for the
reserved Terminal, and its foreground follows the
[process-info rule](native-cli-query.md#windows-interpretation-and-agent-input-preflight); startup
selects nothing from its own sample. A published run naming another provider reports
`agent-provider-mismatch`. An ambiguous run reports `agent-runtime-ambiguous` and a missing root
reports `agent-exited`. Readiness also requires the published
run to name the requested provider. A settling Server, or a failed or mismatched read, selects no
foreground for that step and startup keeps polling within its budget.

- One reservation has one run token; only its own Host Terminal echoing that token advances its
  receipt, and a receipt phase never moves back.
- The prefix never adds input: one line is typed at most once and never replayed.
- The token reaches only the command the managed wrapper ran.
- The receipt can only end startup early and never completes it. The Server's published run is
  required for completion, so a settling Server delays completion until the run settles but never
  fails startup on its own.
- The identity result is `confirmed` under the
  [typed-run boundary rule](native-terminal-run.md#typed-run-boundaries), which also covers this
  prefixed command; cmd launches stay `recognized`.

## Windows argument boundary

A typed line is the one a new terminal's shell gets for the same arguments. cmd takes the command's
name, and PowerShell resolves it as a typed line does, the person's own alias or function first.
Arguments of only `[A-Za-z0-9._:=-]` follow as they are, so the shell echoes one short line. Any
other argument sends them all through the literal argument wrapper, PowerShell text that travels as
UTF-8 in Base64, so it stays one line. Managed PowerShell runs it in the person's own shell; cmd
runs it in a PowerShell without a profile, once that ran the commands in
[`ORCHBEE_SHELL_COMMANDS`](environment-variables.md). No temporary
launcher or execution-policy change is needed. Script arguments use
single-quoted values and array splatting. Native executables use Windows argv quoting.
Batch files use an explicit system cmd with command extensions enabled, delayed expansion
disabled and AutoRun disabled. Embedded quotes are doubled; percent expansion is interrupted
using the empty CD-substring technique also used by the pinned Rust standard library.
The process inherits the terminal console, environment and working directory. No execution
policy bypass or detached native window is introduced. A provider script remains responsible
for any further interpretation it performs internally.

## Results and recovery

Success is `orchbee.agent.start` v1 with `confirmation`, the provider,
reservation identity, elapsed time, the original terminal-send receipt, `place` (`new-tab`,
`here`, `split-right`, `split-down` or `child`) and `panelId`, the Panel the Agent started in. `name` is the title
`--name` gave, or null; `machine` is `local` or a saved machine's ID, with that machine's label in
`machineLabel`; and `task` is `given` after a start with one.
`confirmation` is `launched` when a new Panel's shell runs the Agent as its first command:
`submission` is null, because nothing was typed. It is `sent` after a typed start.
After either, `reservationId` is null and `interactiveReady` is false, because nothing
waited for readiness, unless `--wait-ready` or a task then saw the Agent idle or done. The other two follow a named
start. It is `session` when the canonical Session confirmed readiness; `sessionId`
then names it and holds the name. It is `observed` when observation confirmed readiness;
`sessionId` is absent and the name is not bound, so later commands address the Agent by `--panel`
or `--terminal`. Failure is `orchbee.cli.failure.agent-start` v1 with independently retained
reservation disposition, last observed reservation, bounded upstream cause, input receipt or
submission failure, `place`, and `createdPanelId`, the Panel this invocation created, which stays
open, or null. `own-panel` is a usage refusal, and `name-in-use` exits 3. `place-failed` follows the creation's own failure
kind; its cause names the `tab.create` or `panel.split` operation and the Server's reason, or
`terminal-launch-failed` when the created Panel's shell did not start. Remaining time in the last
observation is historical. Known partial input retains exit 9; unknown input or a lost mutating
reply retains exit 8. Accepted input with unconfirmed cleanup is not startup success.

The picker's startup owner keeps an unknown result for any pending or unknown reservation, accepted
or partially accepted input, unknown delivery frontier, or accepted worker that disconnects without
its typed completion. Closing and reopening does not clear that result; it guards only its own
Panel and only until the workflow deadline. The Panel may start again earlier only after the workflow
proves zero input and a settled reservation, or observes the shell prompt again. A queued completion
is channel-authoritative even if its worker has already exited, so worker-exit observation cannot
discard a Started result.

Timeout, cancellation and release do not kill the Agent. If release is not confirmed, inspect
`agent list` and the terminal before retrying. Never replay an uncertain reserve, complete or
send automatically. Committed bindings
and pending reservations share a Server capacity of 512. Resolve/rename/clear refuse reserved names or terminals
with `launch-pending` (names failure v1). Cold restart drops all names and pending reservations.
Closing a terminal retires its pending reservation. Names are dormant in this release. Detaching a still-live session does not prove the provider session ended.

## Evidence and ownership

`crates/workbench-client/src/agent_start.rs` and `crates/workbench-client/src/agent_start/` own the typed workflow and report, retaining
`ReservationState` and `DeliveryDisposition` independently of the final verdict.
`crates/workbench-client/src/agent_runtime/startup/` owns the shared Snapshot/OBAP reads, exact binding resolution,
process attach/read/detach, the Server identity and published-state reads, and single prompt
submission. These operations preserve the admitted
Client, original absolute deadline and wake; process-read failures still reach one best-effort
detach, and the Paste/optional Codex Right/Enter line is typed at most once; it is submitted
again only after a `settling` refusal that typed nothing.

`orchbee_local_runtime::typed_agent_start` owns the typed line itself: its form for each shell
family, its 8000-byte bound and the run mark. The Server composes with it too, for the
[typed start](../../orchbee-server/docs/agent-start-delivery.md#typed-start) that a window's Start
Agent in this terminal asks for and for a resume line's run mark, so every caller types the same
text into the same shell. Whether and when a line is typed stays with each caller; the checks above
are this workflow's.

`src/cli/agent_start.rs` retains CLI selection, the reference and own-Panel check, the new-Panel
attempt loop and signal finalization; `src/cli/agent_start/place.rs` creates the new Tab or split;
`src/cli/agent_start/report.rs` projects domain facts into the existing CLI failure, status and
JSON fields. Workbench consumes typed reservation, delivery and failure facts directly.
The Server's [canonical model](../../orchbee-server/docs/agent-canonical-model.md) owns reservation
state, and the shared OBAP protocol owns wire validation.

Real Session/Worker/Host validation checks the combined runtime separately.

## Inspecting completed startup

Windows Agent Get v1 (v1 with a selected Client) includes `management` with its own read source, sampled canonical revision and `state`. The Server retains active startup identity only after accepted Complete; manual naming remains unmanaged. Active means that launch was confirmed interactive, independently of later work, attention, freshness or OS focus. Name clear, end/removal/disposal, provider mismatch and exact physical-binding retirement/replacement clear the managed record. Renaming preserves it. Managed names are transient and are not restored from checkpoints.

Pending status carries its original reservation and a current blocked flag. Reads never extend its deadline or complete it. Get marks promptReady false while pending; prompt reads management after its canonical/process preflight and refuses pending startup before sending. The same original admission/total and signal owner apply. Failed Status reads preserve the Agent failure family and operation management in v1. Successful Start v1 adds required interactiveReady to its existing completion and send evidence: true after a named start's confirmation and false after a start without a name. The CLI blocked-start cancellation policy is unchanged. The interactive picker start can wait for canonical attention to clear within its original budget; neither path reports input as needed from screen text, though the picker's observed confirmation accepts a published blocked state as started and the
CLI refuses it as `agent-blocked`.

The native form leaves the provider unset while detection has no result; its name field starts empty and stays optional. Found providers precede manual choices; an explicit choice stays pinned by provider identity across catalog updates. Without an explicit choice, the first found provider becomes the default; a completed empty catalog selects the first manual provider. Startup feedback appears once in the status line and directs unconfirmed outcomes to the terminal. Only a pinned canonical attention observation declares that input is needed; process presence alone never proves readiness.
