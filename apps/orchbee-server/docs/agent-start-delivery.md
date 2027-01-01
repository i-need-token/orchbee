# Agent start delivery

Status: implemented for every Session: one candidate per creation that carried an Agent start and
per [typed start](#typed-start) asked for in a terminal that already runs, the typed line, the early
check, and the one-shot `agentStartFailure` fact. A Windows Session runs managed PowerShell and
marked cmd; a POSIX Session runs zsh, bash and fish with the Host's managed startup, which takes a
creation's start as its first command like managed PowerShell.

## Outcome and scope

`tab.create`, `panel.split`, `workspace.launch` and a Worktree create may carry
`options.agentStart`, a provider of the startable catalog. The Server resolves it into the new
shell's first command, and the Server alone makes sure that start happens: no Client types it. When
it did not happen, the Server says so once on the Presentation.

The `typed-start` Panel Agent action carries a provider of the same catalog for a terminal that
already runs, so that nobody has to remember an Agent's command, or replace a terminal, to start it
with their launch settings. The Server types that start at the idle prompt of the terminal's shell
and says once on the Presentation when it did not happen. [Typed start](#typed-start) holds what
differs from a creation's start.

The Server captures the provider's launch settings with the other terminal preferences. The
provider's native permission option in custom arguments takes precedence over the YOLO preference.
An explicit conversation selection also takes precedence over the generated conversation ID.

Non-goals: typing into a running program, reserving or binding an Agent name, typing a command a
request supplied, and replaying a line. A creation without `agentStart` is never a candidate.

## Candidate

When a creation settles with its terminal started, the coordinator returns the start it carried,
`AgentStartLaunch`: the Presentation and binding the creation committed, the provider, and the
`AgentStartCommand` the launch attached, with the fresh conversation id it may hold. The
dispatcher offers it to the start delivery while it still holds the registry and coordinator locks
the creation settled under, so notes about the new terminal start before any Client input can reach
it. The Terminal generation the binding names at that moment is the launch's generation.

What the candidate does depends on the Host's launch kind of the new terminal, read from its first
process sample:

| Launch kind                           | Delivery                                                                                       | Watch, then fact                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Managed PowerShell, zsh, bash or fish | Nothing typed: the shell runs the first command itself.                                        | 10 seconds from the launch's acceptance, then [overtime](#overtime) while the command runs with no Agent seen.    |
| Marked cmd                            | One gated send of the bare line, retried after a refusal that typed nothing, up to 30 seconds. | 3 seconds from the accepted send, then overtime likewise; no accepted send by the deadline: `prompt-unconfirmed`. |
| Any other program                     | Nothing typed.                                                                                 | `unsupported-shell` at once.                                                                                      |
| None (older Host)                     | Nothing typed.                                                                                 | `terminal-too-old` at once.                                                                                       |

The module comment of `local_terminal_service::agent_start_delivery` holds the states and
transitions; its decision is a pure function of the launch kind, the reads and the send's answers,
with time given by the driver.

### Reads

One thread carries every candidate, each due at its own next read, so one start never waits behind
another's watch. Each read first checks, under the registry and coordinator locks, that the
Presentation keeps the launch's binding and generation and whether Client input or a shell command
reached the terminal. It then reads the terminal through the process observer's on-demand lane, or on
another machine in [one request](agent-report-model.md#periodic-windows-sampling-owner): one fresh
frame for the shell's report and marks, then one process sample. Reads are 250 milliseconds apart,
and 1 second apart in overtime, where a slow command may be read for minutes across several
candidates. A terminal that shows no sample for 30 seconds ends with no fact, unless a [message
waits](#a-waiting-first-message): from the launch's acceptance before its first sample, and from the
last read that had one in overtime.

### The start's command

Managed PowerShell, zsh, bash and fish mark each line they run, and the first one marked in the new
terminal is the start's own. Its marks say that it runs, that it ended, or, once another line is
marked, that a person uses the shell. A shell that has marked nothing yet is still on its way to it,
as while a profile loads. So a shell function that asks something or downloads counts as running
although no program runs under the shell. cmd marks only its prompt, which tells that the line runs
once that mark is gone. Where the marks tell nothing, as after a resize erased them or in a Host
that passes none on, an idle shell stands for the command's end. Idle means a complete sample with
nothing but the root shell, its forks, console hosts and the `gitstatusd` of Powerlevel10k's
prompts.

### Typed line

A marked cmd runs a plain command directly when its tokens need no quoting. Other arguments travel
in the PowerShell argv adapter's encoded command, within the 8000 bytes of every typed line, which
`orchbee_local_runtime::typed_agent_start_line` composes. The line is sent
only when the prompt readiness rule it shares with
[resume](agent-session-resume.md#guards) admits a shell its frame shows at its prompt, a silent one
waiting unlike in resume, and only through the Host's prompt gate, as one idle-prompt
submission of a paste and Enter. A refusal that typed nothing waits 250 milliseconds, or the
prompt's quiet period when the Host found it settling, and reads again. A Host without the gate ends
`terminal-too-old`. Any other result ends with no fact and is never sent again, since part of the
line may have been typed. At most one line is ever typed per launch.

Client input before the send ends the candidate silently: typed bytes, key and text input and
pastes on a controller, and every Client send, as for resume; focus, mouse reports and resizes do
not. So does a shell command the Host observed before the send. Both are checked at every read and
again under the send's own locks, so an input either precedes the send's admission or follows its
send. After the line was typed, and in a managed shell, input goes into the start's command or into
the Agent and ends nothing. A line the shell runs after the start's command does: from then on a
person uses the shell.

### Early check

The watch reads the terminal like a Client's early check. The [start's command](#the-starts-command)
over after a process of the provider was seen ends `exited`, and over with none seen `not-found`.
Its marks tell its end at the next read. Where they tell nothing, an idle shell with none seen
counts only at the end of the watch, since a shell that starts up looks idle too. A command still at
work at the end of the watch with none seen goes into overtime. Anything else, an unreadable sample
included, ends with no fact.

### Overtime

A first command or typed line can run long before it starts the Agent, such as a version manager's
shim that installs tools first. While it still runs at the end of its watch with no process of the
provider seen, the candidate reads on until 3 minutes from the launch's acceptance:

- A process of the provider: the early check above applies for 3 seconds from that read, so an
  Agent still running then ends nothing, and a shell idle again before then ends `exited`.
- The command's end by its marks, or the shell back at its prompt, with none seen ends `not-found`
  at that read, so the fact's `at` is when the command gave up. Back at its prompt means what the
  readiness rule admits: the shell's own prompt marks say it waits for input. An idle shell does not
  count here, since a script runs its children from the shell one after another, and
  between two of them the shell looks idle while its command still runs.
- The cap ends with no fact, as does a terminal without a sample for 30 seconds.

Client input ends nothing in overtime either: whatever the person types into a command that still
runs is theirs, and the watch only reads. The guards still end it silently when the Presentation
leaves or rebinds or its terminal stops answering.

### A waiting first message

A start's [first message](agent-interface.md#agent-starts) waits for the Agent however long the
start's command takes, and only this candidate tells the person that the command ended. While the
message waits, neither the cap nor a terminal without a sample ends the candidate, and an Agent that
runs at the end of a watch keeps it in overtime, where its exit still counts.

Each read hands the message whether the command still runs without the Agent, and what the terminal
shows meanwhile. There the command may ask the person something, such as a version manager whether
to trust the folder, and what they type there answers it. The shell may be theirs once the command
ended, so in a terminal that a person typed into, the end counts only after the shell was left alone
for 2 seconds. Input after the end, another line, or a program that runs there by then leaves the
terminal to the person: the message fails as `person-typed`, the terminal stays, and the fact stands
on the Presentation as after any start, unless the Agent runs there after all.

### Abnormal ends

| Case                                    | What ends the candidate                                                                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server stop                             | The stop joins the thread before the observer stops; every candidate is dropped, nothing typed, no fact.                                                            |
| Panel or Tab closed, Presentation moved | The next read's guard finds it gone or rebound; ends with no fact.                                                                                                  |
| Worker lost or terminal fenced          | The guard finds no started terminal of the launch's generation; ends with no fact.                                                                                  |
| Host never reports a prompt             | A marked cmd ends `prompt-unconfirmed` at 30 seconds; a shell never sampled ends with no fact. A typed start ends `prompt-unconfirmed` at 10 seconds in both cases. |
| Command outlasts overtime               | No Agent seen and no prompt back within 3 minutes of the launch's acceptance; ends with no fact.                                                                    |
| A person stops a draft's start          | The message fails and the terminal ends; the next read's guard finds that and ends with no fact.                                                                    |
| Thread not running                      | The offer is refused and the start is dropped; nothing is typed. A typed start's request answers `unavailable`.                                                     |

## Typed start

`workbench.panel-agent` with the `typed-start` action names a Presentation, the binding the Client
expects and a provider of the startable catalog; it carries no command text. It needs what a
creation needs, navigation management and terminal creation, and a Client sends it only to a Server
whose handshake lists `agent-typed-start`. The Server answers before anything is typed:
`typed-start-accepted` once the delivery took the start as a candidate, or `failed`, with nothing
taken and no fact:

| Reason             | Found when                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-mismatch` | The request names another Session.                                                                                                                                                      |
| `unbound`          | The Presentation is gone or shows no terminal.                                                                                                                                          |
| `binding-changed`  | The Presentation shows another terminal than the Client expected.                                                                                                                       |
| `unavailable`      | The Workbench is not ready, no started terminal answers for the binding, the launch settings cannot be read, a start is already under way in that terminal, or the thread does not run. |

The candidate's command is the one a creation resolves for that provider on the terminal's machine:
its fixed words, a fresh conversation id where the provider takes one at launch, and the launch
settings captured at the request. The terminal's Worker and Host are the ones its binding names, on
whichever machine they run, as for every read and send of the delivery.

The candidate follows a creation's with these differences, because its terminal already ran and a
person waits to hear why nothing was typed:

- Shells: every marked shell takes the line, managed PowerShell, zsh, bash and fish like marked
  cmd, since their first command is long past.
- Line: the one a Client's start types into that shell family, from the same
  `orchbee_local_runtime::typed_agent_start_line`. A shell that strips a run mark gets a fresh one,
  which keeps the line out of the person's history, and PowerShell a Right key before Enter. A line
  over the bound ends `unsupported-shell`.
- Deadline: 10 seconds from the request, not 30, and a terminal no read sampled by then ends
  `prompt-unconfirmed`.
- Prompt: a read whose marks show a command running in the shell ends `prompt-unconfirmed` at once,
  and one that cannot tell reads again until the deadline. Any other shell goes to the Host's gate
  whether its frame shows it at its prompt or shows no prompt mark at all, as in
  [resume](agent-session-resume.md#guards): a repaint erases the marks while the gate still holds
  the prompt, and the gate alone decides whether it is fresh and empty and no program holds the
  terminal.
- Refusals: a prompt that still settles, or a shell that has marked none since its launch, is asked
  again as a creation's is, up to the deadline. Any other refusal that typed nothing ends
  `prompt-unconfirmed` at once, since that prompt stays as it is until the person acts.
- Guards: Client input since the request ends the candidate `prompt-unconfirmed`, whether a read or
  the send's own admission finds it. A shell command the Host observed ends nothing: the shell ran
  commands before the request, and the gate types only at a fresh prompt. The admitted line counts
  as the person's own input to that terminal, as a Client's send does, so a resume line or an
  interface intent still waiting there is refuted.
- Watch: 3 seconds from the accepted send. A shell that reports its command still running is not
  idle yet, whatever its processes show, since the person's own function of the Agent's name can
  run with no process to show; such a line goes into [overtime](#overtime) instead of ending
  `not-found`.
- End: only the fact. The first message, the Agent draft, the new conversation and the catalog row
  are the terminal's creation's and stay as they are.

A terminal carries one candidate at a time. A typed start for a terminal whose candidate still
lives, a creation's or an earlier typed start's, is refused `unavailable` with nothing taken. The
request never publishes a fact itself, since a fact on that Presentation would read as the other
start's failure to the Client that waits for it.

## Outcomes

A start that happened shows nothing new: the Agent's own screen appears, and the Agent run's
`opening` state comes from ordinary observation.

A start that did not happen publishes `agentStartFailure { at, providerId, reason }` on the
Presentation in the [Workbench snapshot](../../../schemas/workbench/README.md), in one revision and
only while the Presentation is still bound as the creation committed it or as the typed start's
request named it. A `send` start of an [Agent
draft](../../../schemas/workbench/README.md#agent-drafts) whose message had not gone in goes back to
its draft instead and publishes nothing, unless its terminal was left to a person; one whose
terminal cannot be ended publishes the fact as any start does:

| Reason               | Found when                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `not-found`          | The start's command ended and no process of the provider was seen.                                                             |
| `exited`             | A process of the provider was seen, then the start's command ended.                                                            |
| `unsupported-shell`  | The shell is not managed PowerShell, zsh, bash or fish, nor a cmd Orchbee marks.                                               |
| `prompt-unconfirmed` | No gated send was accepted within 30 seconds, or a [typed start](#typed-start) found no idle, empty prompt; nothing was typed. |
| `terminal-too-old`   | The terminal's Host records no launch kind or has no prompt gate.                                                              |

A creation's `not-found` also marks that provider's [catalog](../README.md#agent-catalog) row
`not-found` until the next completed lookup answers again; a row the catalog cannot check, or one no
completed lookup has answered, stays as it is. A typed start's marks no row, since a shell that
already ran may find its commands elsewhere than a new one does.

### What Clients show

The fact follows `agentNotResumed`: runtime-only, never checkpointed, gone only with its binding,
no timer, and each fact advances the revision exactly once. A Client that shows the fact shows each
one once, keyed by Presentation and `at`, and only within 60 seconds of `at` by its own clock, so a
Client that connects later says nothing. The notices themselves belong to the Clients.

## Invariants

- At most one typed line per candidate, only into the Terminal generation its Presentation's
  binding named when the candidate was taken, only through the Host's prompt gate, and never after
  Client input reached that terminal since then, nor, for a creation, after a shell command did.
- A creation's managed PowerShell, zsh, bash and fish, and every unsupported shell, receive nothing
  from the Server.
- A terminal carries at most one candidate, and a typed start's request publishes no fact, so no
  start is ended, replaced or spoken for by another.
- Each candidate ends exactly once, with at most one fact; a quiet end costs no revision.
- Each candidate end writes one diagnostic line, `component=agent-start outcome=<kind>`, with no
  id.

## Evidence

A decision-table test drives the candidate on a controlled clock across launch kinds and read
sequences: PowerShell running, idle, exiting and unread; cmd typing once, not found, exiting,
waiting for its prompt, never confirmed, retrying refusals, refused to the deadline, without the
gate and with a failed send; another shell, an older Host, a terminal never sampled and a
Presentation that leaves. An overtime table checks the fact and when it ends: PowerShell's first
command failing after its watch, through idle moments without its prompt and reads without a sample;
starting the Agent after its watch; an Agent that then exits at once; a command busy until the cap;
and cmd's typed command failing after its watch. A guard test shows that Client input seen by a read
or by the send's admission types nothing, while input after the line, into PowerShell's Agent, or
into a first command in overtime ends nothing. A table of the shell's marks separates a command that
runs no program from one that ended and from another line after it. A table of a waiting message
covers the end of a command past the cap, an Agent's exit after its watch, and a person's input
before and after the command's end, which never costs them a shell they use. Managed zsh, bash and
fish take PowerShell's transition, so the tables drive PowerShell for all four. The gate's own
refusal, settling and acceptance rules are resume's, and so is their evidence.

Three more tables drive a typed start's candidate the same way. Every marked shell types once at an
idle prompt, marked or silent. Nothing is typed, with the fact and the time it ends, for a busy
shell, a command that starts while the reads cannot tell, a prompt never decided, a terminal never
sampled, Client input seen by a read or by the send's admission, a silent shell the gate refuses,
a settling or unmarked prompt asked again and then typed or refused to the deadline, another
program's terminal, an older Host, a Host without the gate, a line over the bound and a
Presentation that leaves; a failed send is never sent again and ends with no fact. After the line,
the watch ends not found, exited, with an Agent the shell's own command starts late, with a command
that returns without one, and with input after the line, which ends nothing.

On macOS a process witness runs this build's Server, Worker and Terminal Host with zsh as a new
terminal starts it, in a home of its own, with a script under the Agent's command name. At the
shell's first prompt the line is typed once and the command runs with the launch arguments of the
settings. A shell that runs a program, or whose line holds typed text, is typed nothing and ends
`prompt-unconfirmed`. A second request while the first start lives is refused `unavailable`, and
the command runs once.
