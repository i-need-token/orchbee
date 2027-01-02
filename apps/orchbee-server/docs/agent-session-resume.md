# Agent session resume

Status: implemented for managed Sessions on Windows, macOS and Linux: the
`terminal.restore_after_restart` setting, the retained format, capture, delivery after a restart at a prompt the Host confirms, the
one-shot notice when a resume is given up, [carry-forward](#carry-forward) of what is known of a
run, the run's own [carried options](#carried-options) and
[configuration directory](#configuration-directory), and five [process sources](#process-source)
that need no hook: what the Agent itself told its terminal, its own run table, the session that holds
what was last sent from the terminal, the conversation id bound on the Agent process's own command
line, and the one session its store holds for the run's directory.

Since the user-facing Agent integration was removed, a hook candidate comes only from an
integration a user enabled in an earlier version, and never on Windows, which withdrew the
[Agent observation channel](../../../crates/agent-integration-writer/README.md#windows-observation-channel-withdrawn).
Everyone else resumes only through the process sources: the Agents their [coverage](#coverage)
names, and any Agent started with its conversation id on its command line, such as
`codex resume <id>`. The setting's description speaks only of supported Agents.

## Outcome and scope

A user runs supported Agents in Panels, and the managed Server restarts from its checkpoint. Each
Panel's supported Agent Session should reopen in that Panel once, and so should that of a terminal on
[another machine](#another-machine), also when only that machine started again. Every managed Session
keeps a checkpoint and shares this format and these rules; the macOS and Linux line is typed into managed
zsh, bash or fish.

Non-goals: replaying a command, relaunching an arbitrary program, restoring managed Agent names,
and restoring a terminal screen or history. A resumed Agent appears without its former name.

A resume command an Agent reports is never kept or run, since that would let any process in a Panel
schedule execution at the next restart. Of [what an Agent told its terminal](#the-agents-own-report)
the Server takes the conversation id and the options the Agent's own table row knows, and composes the
line itself.

## Provider table

The table is closed and lives in Server code: `AgentResumeProvider` with its id validator, the
program builder of delivery, and the conversation id table, which holds both the typed resume
arguments and the [command-line bindings](#command-line) in one place.

### Admission

A provider joins when all four hold:

1. Its resume form is source-verified or documented.
2. The typed id is bound to a value-taking option or a resume subcommand, so the documented grammar
   cannot read it as a positional prompt.
3. A strict per-provider validator accepts the id, and every accepted id is inert in cmd,
   PowerShell, zsh, bash and fish and cannot start with `-`.
4. A wrong or stale id can only cause an error, or an empty or new session.

Same-id evidence from source is preferred. Documentation or Herdr precedent is enough under rules
2–4, because a wrong id then costs one failed resume and never sends a prompt. Each provider id is
its native process provider id and, for every provider with a hook adapter, its hook-contract
provider id; a test asserts both, since a mismatch would silently drop all of that provider's
candidates. Of a provider without an adapter only its own [processes](#process-source) name the
sessions.

What an Agent does by itself in a conversation it opens again is its own: J-Code goes on with a turn
that was interrupted, and AtomCode from 5.3.2 on sends a prompt again that had no answer yet.

### Rows

U is a hyphenated UUID: 8-4-4-4-12 hex digits in either case, 36 characters. Evidence: S is source,
D is documentation, H is Herdr precedent, R is a run of the real Agent. "Directory" says whether
resuming outside the session's own directory changes the outcome; the retained-directory gate applies to every row regardless.
"Re-reports" says when a resumed run reports its session again; until then
[carry-forward](#carry-forward) keeps the delivered reference.

| Provider id      | Program        | Typed arguments (cmd)                                                       | Valid id, max length                                                                 | Directory            | Wrong or stale id                           | Re-reports                   | Evidence   |
| ---------------- | -------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------- | ------------------------------------------- | ---------------------------- | ---------- |
| `claude-code`    | `claude`       | `--resume=<id>`                                                             | U, 36                                                                                | yes                  | error, exits                                | yes                          | S, witness |
| `codex`          | `codex`        | `resume <id>`                                                               | U, 36                                                                                | gate                 | error, exits                                | yes                          | S, witness |
| `grok`           | `grok`         | `--resume=<id>`                                                             | U, 36                                                                                | no                   | error; UUIDs never match titles             | yes                          | S          |
| `opencode`       | `opencode`     | `--session=<id>`                                                            | `^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$`, 30                                              | 1.1.25 yes; 2.x no   | 1.x exits 1; 2.x empty session with that id | 1.x on first prompt; 2.x yes | S          |
| `kilo`           | `kilo`         | `--session=<id>`                                                            | as OpenCode, 30                                                                      | no                   | error, exits                                | on first prompt              | S          |
| `mimo`           | `mimo`         | `--session=<id>`                                                            | as OpenCode, 30                                                                      | as OpenCode 1.x      | an empty screen that takes no key           | never: no hook               | D, R       |
| `cursor`         | `cursor-agent` | `--resume=<id>`                                                             | U, 36                                                                                | probably             | error or new chat                           | probably no                  | D, H       |
| `qodercli`       | `qodercli`     | `--resume=<id>`                                                             | U, 36                                                                                | yes                  | error or new session                        | yes                          | D, bundle  |
| `antigravity`    | `agy`          | `--conversation <id>`                                                       | U, 36                                                                                | undocumented         | error or new conversation                   | on first prompt              | D          |
| `droid`          | `droid`        | `--resume=<id>`                                                             | U, 36                                                                                | probably             | error or new session                        | yes                          | D, H       |
| `kimi`           | `kimi`         | `--session=<id>`                                                            | `session_` and a version 4 U, 44                                                     | strict spelling      | error, exits                                | yes                          | S          |
| `letta`          | `letta`        | `--conversation <id>`; `default:<a>` → `--conversation default --agent <a>` | `^(?:local-)?conv-U$`, `^local-conv-[0-9]{1,9}$`, `^default:agent-(?:local-)?U$`, 56 | no                   | error or new conversation                   | yes                          | S          |
| `devin`          | `devin`        | `--resume <id>`                                                             | `^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){0,7}$`, 64 (provisional)                             | yes (else prompts)   | error or new session                        | unknown                      | D, H       |
| `hermes`         | `hermes`       | `--resume <id>`                                                             | `^[0-9]{8}_[0-9]{6}_[0-9a-f]{6,12}$`, `^local-[0-9a-f]{64}$`, 70                     | no                   | error, exits                                | yes                          | S          |
| `pi`             | `pi`           | `--session <id>`                                                            | U, 36                                                                                | yes (else forks)     | error, exits                                | yes                          | S          |
| `omp`            | `omp`          | `--resume <id>`                                                             | U, 36                                                                                | no                   | error, exits                                | yes                          | S          |
| `gemini`         | `gemini`       | `--resume=<id>`                                                             | U, 36                                                                                | yes                  | error, exits                                | yes                          | S          |
| `github-copilot` | `copilot`      | `--resume=<id>`                                                             | U, 36                                                                                | no                   | new empty session with that id              | unknown                      | D          |
| `qwen-code`      | `qwen`         | `--resume=<id>`                                                             | U, 36 (arena `-agent-…` ids fail closed)                                             | yes                  | "No saved session found", exits 1           | yes                          | S          |
| `cline`          | `cline`        | `--id <id>`                                                                 | `^[0-9]{13}_[0-9a-z]{5}$`, 19                                                        | no                   | empty session with that id, or error        | on first run                 | S          |
| `minimax-code`   | `mcode`        | `--session=<id>`                                                            | `^mvs_[0-9a-f]{32}$`, 36                                                             | unknown              | its interface says so and opens none        | never: no hook               | S          |
| `mastracode`     | `mastracode`   | `resume <id>`                                                               | U, 36                                                                                | no                   | new empty session that says so              | unknown                      | S, R       |
| `kiro`           | `kiro-cli`     | `chat --resume-id <id>`                                                     | U or `sess_` and U, 41                                                               | yes                  | error                                       | never: no hook               | D, S       |
| `amp`            | `amp`          | `threads continue <id>`                                                     | `T-` and U, 38                                                                       | no                   | error, exits 1                              | never: no hook               | D, S       |
| `maki`           | `maki`         | `-r <id>`                                                                   | `^[1-9A-HJ-NP-Za-km-z]{21,22}$`, 22                                                  | yes (moves it there) | error                                       | never: no hook               | D, S       |
| `muse`           | `muse`         | `resume <id>`                                                               | U, 36                                                                                | yes                  | undocumented                                | never: no hook               | D          |
| `atomcode`       | `atomcode`     | `--resume <id>`                                                             | version 4 U, 36                                                                      | no                   | error, exits                                | never: no hook               | S          |
| `codebuddy`      | `codebuddy`    | `--resume <id>`                                                             | U, 36                                                                                | yes                  | error, exits                                | never: no hook               | D, R       |
| `command-code`   | `command-code` | `--resume <id>`                                                             | U, 36                                                                                | yes                  | error, exits 1                              | never: no hook               | D, S       |
| `deveco`         | `deveco`       | `--session=<id>`                                                            | as OpenCode, 30                                                                      | as OpenCode 1.x      | error, exits                                | never: no hook               | R          |
| `reasonix`       | `reasonix`     | `--resume <id>`                                                             | `^[0-9]{8}-[0-9]{6}\.[0-9]{9}-[A-Za-z0-9._-]+$`, 128                                 | yes                  | error, exits                                | never: no hook               | D, R       |
| `snow`           | `snow`         | `-c <id>`                                                                   | version 4 U, 36                                                                      | no                   | new empty session                           | never: no hook               | R          |
| `mothx`          | `mothx`        | `--resume <id>`                                                             | `^[0-9a-f]{16}$`, 16                                                                 | yes                  | error, exits                                | never: no hook               | R          |
| `jcode`          | `jcode`        | `--resume <id>`                                                             | `^session_[A-Za-z0-9-]+_[0-9]{10,}_[0-9a-f]+$`, 128                                  | no                   | error, exits 1                              | never: no hook               | D, S       |
| `openclaw`       | `openclaw`     | `tui --session <key>`                                                       | `^agent(?::[A-Za-z0-9._-]+){2,}$`, 128                                               | no                   | empty session of that key                   | never: no hook               | R          |
| `prime-agent`    | `prime-agent`  | `--resume <id>`                                                             | U, 36                                                                                | no                   | its list of sessions                        | never: no hook               | D, S       |
| `doubao`         | `doubao`       | `--resume <id>`                                                             | `^[1-9][0-9]*$` within 64 bits, 20                                                   | no                   | error, exits                                | never: no hook               | D, R       |

Where a wrong id creates a new or empty session under that same id (Copilot, OpenCode 2.x, Cline),
that session reports the id again, so the reference stays stable and harmless. Cline's adapter keys
each session by the core session id its plugin setup receives, the id `cline --id` resumes, and
drops subagent runs.

OpenCode 1.3.4 through 1.18.30 and Kilo report their sessions from Orchbee's server plugin.
OpenCode 2.x runs server plugins in a process that never shares the Agent's console, so on Windows
it reports through Orchbee's TUI plugin instead, which runs in the TUI process that owns the
console, as the
[Windows integration model](../../orchbee/docs/windows-agent-integrations.md#opencode-automatic-discovery)
describes. Every OpenCode client shares one session service, so the TUI plugin reads only its own
TUI's route and session data and reports the root of the session that TUI displays, never another
Panel's session:

- a newly displayed root ends the root reported before it and starts itself;
- returning to a root the TUI already left ends the current one and reports nothing, because the
  Server never reopens an ended session;
- the home screen, a plugin page, or a session whose data has not loaded changes nothing;
- busy and idle follow the displayed root's status.

A 2.x Panel therefore holds the exact id of the root it shows, or no reference at all. An existing
2.x session opens in its own recorded directory whatever the current one is. The typed form stays
`--session=<id>`: `--continue` opens the most recently updated root session of the directory
across every client of the shared session store, which may be another Panel's.

MiMo Code is a shell around OpenCode 1.x and follows its row. None of OpenCode's plugin reporting
extends to it, since its plugin directory is unverified.

Two Agents meet an id they do not know with worse than an error, so on this computer the session is
looked up in the Agent's own store before the line is typed, and a reference to one that is not there is
[consumed](#consumption):

- MiMo Code shows an empty screen that takes no key, Ctrl+C included.
- Mastracode below 0.45.0 takes `resume <id>` for a prompt and runs it with every tool auto-approved.
  Every thread that 0.45.0 or later wrote in has `modelPersistenceVersion` in its metadata, and only such
  a one is ever captured or opened.

### Tokens and quoting

- One builder turns a reference into argument tokens; the typed line and
  [carry-forward](#carry-forward)'s binding both use it. It sits beside the command-line binding
  table, and every typed form is one of that table's bindings, so a resumed run's command line
  names the id it was given.
- An option whose value is optional is typed `--name=<id>`, so the value stays glued to its option:
  no parser takes it as a positional prompt, and a parser without `=` support rejects it harmlessly.
  A required-value option or a subcommand takes a separate token. Claude Code's value is optional,
  so it takes `--resume=<id>`. OMP keeps `--resume <id>`, whose next-token consumption is
  source-verified while its `=` support is not.
- Resume tokens use only `[A-Za-z0-9_=-]`, the `.` of Reasonix's ids and the `:` of OpenClaw's keys,
  never `'`. Letta's stored `default:<agent>` key is split into `--conversation default --agent <agent>`
  before it is typed.
  [Carried options](#carried-options) follow them and may add `:`, `/`, `\`, `.`, `+` and `,`; no token
  ever holds a space, a quote or a character that cmd, PowerShell, zsh, bash or fish
  expands.
- Programs resolve in cmd, as a typed PowerShell line resolves them, the person's own alias or
  function of the name first, and as a command zsh, bash and fish find, and none is a cmd internal
  command: `cursor-agent`, never the generic
  `agent`; `qodercli`, never the IDE dispatcher `qoder`, or `qoderclicn` for a conversation only
  Qoder's edition for China holds; and `agy`.
- PowerShell single-quotes every argument token. A quoted token is a plain string, never a
  parameter, so it reaches a native program verbatim and an npm `.ps1` shim's `$args` intact. cmd
  takes the tokens bare. zsh, bash and fish take the program and tokens through the shared quoting
  of a [typed Agent start](../../orchbee/docs/windows-agent-start.md#typed-start-in-zsh-bash-and-fish),
  where every token is a plain word. In every shell the person's own alias or function of the
  program's name runs, as for a line they typed.

## Inputs and trust

- Untrusted: hook envelopes (local and already admitted), checkpoint bytes (strictly parsed),
  Client input, the [reports](#the-agents-own-report) of a terminal's processes, which the Host
  proved to come from that terminal and no more, and the run table entries and session store files of the
  [covered](#coverage) Agents, which any process of the user can write (bounded, strictly parsed,
  and admitted only for the exact processes or the run's own directory they name).
- Trusted after admission: canonical Agent sessions, Workbench membership, and command and process
  evidence the Worker reports for one exact Terminal generation. That includes the command line of
  the published run's own process in the Host's sample, read only through the closed
  [binding table](#command-line); the Panel's reports and any reported command text never are, and the
  words of a process's report are read through that same table.
- Absence: a Presentation without a reference restores a plain shell.

## Data

- `AgentResumeProvider` is the closed provider table. `RetainedAgentSession` pairs a provider with
  its native session id, which must be valid in that provider's own grammar (the
  [table](#rows)) and is kept verbatim, never case-folded. Every grammar admits only ASCII letters,
  digits, `_` and `-`, plus the `.` of Reasonix's ids and the `:` of OpenClaw's keys and of Letta's
  stored key, which is never typed, and no id begins
  with `-`, so an id carries no option or command injection. The id is checked at capture and
  again at parse. It also keeps the run's [carried options](#carried-options), checked the same way,
  and its [configuration directory](#configuration-directory).
- The checkpoint `agentSessions` list holds one `presentationId`, `provider` and `sessionId` row per
  Presentation, with the carried options as `arguments` and the configuration directory as
  `configDirectory` when there are any. The
  [checkpoint contract](workbench-checkpoint.md#per-presentation-agent-session-references) owns its
  validation, carry-over and order.
- `WorkbenchAuthority` keeps restored rows as pending restart intent keyed by Presentation.
  `pending_agent_session` reads an entry, `take_pending_agent_session` consumes it and
  `return_pending_agent_session` puts back one a refused send took; none changes the Workbench
  revision. `give_up_agent_resume` consumes an entry and publishes the
  [notice fact](#what-clients-show), one revision.
- The Session coordinator owns what is [known](#carry-forward) of each run's session, the session a
  typed line opens until its Agent shows, and when a run of each Agent last left each directory. They
  live only in memory, for one Server lifetime.
- A `ProcessSourceEntry` is what the files of one exact run, its pid and creation time, told when they
  were read: the session its Agent's run table, the last message sent or its session store names, with
  that source and the run's configuration directory, or none. It is read just before one capture and
  lives only for that capture.
- Each committed process sample keeps the published run's arguments after its program, read from
  that run's own row, for as long as the run stays published, and the run's own process with its
  descendants, at most 32, and its directory, which the run table and session store reads look up
  and its terminal [opens in again](workbench-checkpoint.md#per-terminal-directory-restoration),
  the session it [told its terminal](#the-agents-own-report), or that it has none, and the times at
  which [Enter was pressed](#last-message) in its terminal.
  They live only in memory and are never written; a conversation id bound in the arguments is the
  [command-line](#command-line) source.

## Capture rule

Each checkpoint capture computes at most one live reference per bound Presentation. The session a
typed line opened decides first while its run names no other ([carry-forward](#carry-forward));
otherwise these steps decide.

1. **Candidates.** The Agent cell supplies root hook sessions whose provider has a table row, whose
   canonical session is `Live` with no parent, and which hold a navigable attachment of this
   Presentation whose generation is the creation id of its current Terminal generation.
2. **Command evidence** of that generation:

   | Evidence                            | Candidates kept                                                  |
   | ----------------------------------- | ---------------------------------------------------------------- |
   | An open command with id X           | Those whose run token is X; if none match, the tokenless ones.   |
   | The latest command completed        | The tokenless ones only: a token names a command that has ended. |
   | No command ever observed, as in cmd | All.                                                             |

3. **Process identity** of that generation:

   | Identity                                                       | Effect                                                           |
   | -------------------------------------------------------------- | ---------------------------------------------------------------- |
   | `Agent { provider: p }`                                        | Keep candidates of provider `p` only.                            |
   | An unreadable command line, of a run published as provider `p` | The same: the Agent wrote a title over its arguments.            |
   | `None`                                                         | Drop all: the provider exited without a session-end observation. |
   | Any other `Unknown`, `Unsupported`                             | No effect.                                                       |

4. **Result.** Exactly one distinct `(provider, native key)` gives a reference, and only if the key
   is a valid id. Two or more give none.
5. **Process source.** When no candidate remains, whether none was supplied or steps 2 and 3
   refuted all, the generation's published run decides through its own process while step 3 keeps
   that run's provider: the session it told its terminal, else the run table entry read for that exact
   run, else the session that holds the last message sent from its terminal, else the one conversation
   id bound on that run's own command line, else the sole session its
   Agent's store holds for the run's directory since the run was alone there, gives the reference
   ([process source](#process-source)). Otherwise none.
6. **Excluded sources.** Explicit Panel Agent reports, other report sources, process names alone,
   screen and scrollback content, a directory's most recent session among several and a reported
   command beyond the id its Agent's row binds never grant a reference.

The canonical attachment ties a session to its Panel, the generation ties it to the live terminal,
and run token and process identity refute stale or foreign sessions. A hook session therefore wins
over the process source, and ambiguity fails closed without consulting it.

The Session coordinator joins checkpoint targets to their Presentations through current
registration at the exact generation each target names, asks the Agent cell for candidates under
the registry, coordinator and Agent cell lock order, and applies steps 2–5. A stale target, an
unreadable registration or an unavailable Agent cell contributes no live reference, so pending
references still carry over. Capture then writes, per member Presentation in capture order, its
live reference, else its pending one, beside a directory row; the first Presentation keeps a shared
`(provider, sessionId)`.

Capture uses the triggers of the [running save model](workbench-checkpoint.md#running-save-model),
which follows what Agents do within seconds, and the fresh final capture at clean stop. What began
in the last seconds before a crash may be missed. An Agent that ended a moment before its computer
went down is captured in the session it was known in, as
[ended terminals](workbench-checkpoint.md#ended-terminals) says.

### Process source

When no hook candidate remains, the generation's published run names its session through its own
process, in this order:

1. what its Agent [told the terminal](#the-agents-own-report);
2. its Agent's [run table](#run-table) entry, or the title it gives its terminal;
3. the session that holds the [last message](#last-message) sent from the terminal;
4. the conversation id bound on its own [command line](#command-line), for every provider in the
   table;
5. the sole session its Agent's [session store](#session-store) holds for the run's directory.

The first three follow the conversation the process holds now, while the command line names the one
the process started in. The session store matches by directory and time rather than by
process, so it is the weakest and decides only when none of the others names a session. Each admits
only the published run, its pid and creation time, while step 3 of the capture rule keeps that run's
provider. The order is decided in one place, `select` in the Session coordinator's `agent_resume`
module.

Pi, Kimi, MiniMax Code and a Claude Code that Node runs write a title over their command line on
macOS and Linux, which then reads as one word and names neither a session nor options; on Windows it
stays as it was.

#### Coverage

| Source        | Provider ids                                                                                                                                                                                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Own report    | `kimi`; `pi` from 1.7.0, `omp` from 19.4.1, `qodercli` from 1.2.0, `droid` from 1.23.0, `hermes` from 0.23.5, `maki` from 0.8.3, `prime-agent` from 0.10.9 and `devin` from 3000.17.16 on; on macOS and Linux `codex` without full access                                  |
| Run table     | `claude-code`, `codex`, `grok`, `cursor`, `qwen-code`, `github-copilot`, `cline`, `kimi`, `antigravity`, `minimax-code`, `mothx`, `amp`, `atomcode`, `doubao`, `jcode`, `kiro`, `letta`, `maki`, `openclaw`, `reasonix`; on Windows `mastracode`; on macOS and Linux `omp` |
| Last message  | `codex`, `pi`, `omp`, `prime-agent`, `cursor`, `droid`, `gemini`, `qodercli`, `opencode`, `kilo`, `mimo`, `deveco`, `devin`, `hermes`, `letta`, `codebuddy`, `command-code`, `mastracode`, `muse`, `openclaw`, `snow`                                                      |
| Title         | `opencode`, `kilo`, `mimo`, `deveco`                                                                                                                                                                                                                                       |
| Command line  | every provider in the [table](#rows)                                                                                                                                                                                                                                       |
| Session store | `codex`, `pi`, `omp`, `prime-agent`, `droid`, `qodercli`, `kimi`, `gemini`, `antigravity`, `opencode`, `kilo`, `mimo`, `deveco`, `cline`, `minimax-code`, `maki`, `amp`, `letta`, and the sessions whose [messages](#last-message) name their directory                    |

Hermes before 0.23.5 records a CLI run under an id that its own session list never holds, so its run
entry would resume nothing and its messages tell the conversation.

The paths of the Agents' files are the ones the Server's home gives: process samples carry no
environment, so an Agent pointed at another directory for itself alone is not seen. Claude Code and
Codex are the exceptions, which are looked for in every
[configuration directory](#configuration-directory) a person keeps for them. The Server never reads
another process's environment. Before each capture the Server lists, under the coordinator lock, the
published runs of a covered provider that step 3 keeps, each with its processes and directory from
the latest sample, whether another published run of that provider shares the directory, what is
known of its session, the title of its terminal and when Enter was pressed there, then reads their
files with no lock held, those of all runs of one Agent on one machine together. Every read is
bounded: at most 4,096 entries per listing or open files per process, a whole JSON file within 1
MiB, a header line within 256 KiB, and 64 MiB of a database, its log included, or 192 MiB where it
is itself a log, and anything missing, unreadable, oversized, malformed or ambiguous is no session,
never an error. The capture admits an entry only while the generation still publishes that exact
run, so a run that changed in between gains nothing. Restore never reads these files, and the
entries are kept only for that capture.

#### Another machine

The files of an Agent in a terminal on another machine are read there: the Server asks that machine's
`orchbee-files` process about all runs of one Agent together, and the same reader answers. The times
at which Enter was pressed are taken to that machine's clock first.

- **A save waits for no machine.** It takes what was told last and has the machine asked again, every
  5 seconds at most. A session that a run table or a message named counts whatever changed since. What
  only a store told, or that the files name none, counts only while the same runs are there, each
  known in the same session. Another save follows once a machine told another session than before.
- **Three times the Server asks for this moment and waits:** before a clean stop ends the processes
  there and at a restart in place, each time a second at most, and once a machine is back, before its
  terminals [start there again](../README.md#remote-node-loss), three seconds at most.
- **A machine that started again names no process of before.** So from the moment its node was lost
  until a Worker of the node serves the same terminals again, files that name no session for a run
  take back nothing that was known of it, and neither do failed samples. The same holds on every
  machine, this computer included, for a terminal its Host no longer runs: until another takes its
  place, each save keeps the folder and the Agent it was last seen with.

#### The Agent's own report

With the [OSC 7577 Program Resume protocol](https://www.superlogical.com/rex/docs/build/program-resume)
an Agent tells its terminal the command that opens its conversation again, whenever that changes. The
Host proves and keeps the last report of each process
([program resume](../../terminal-host/docs/runtime-model.md#program-resume)) and gives it with a
process sample. This is the one source that needs neither the Agent's files nor its directory, so it
also tells apart several runs of one Agent in one folder, and on another machine.

- **Whose.** The published run's own process, else the one program of the same provider it started, as
  npm's Codex starts the native one.
- **What counts.** The id that the provider's [command-line](#command-line) row binds in the reported
  arguments, and the options its grammar knows, which are [carried](#carried-options) where the run's
  own cannot be read. Oh My Pi names the file instead, with `--restore`, and Prime Agent with
  `--resume`: the id is the end of its name, as `--resume <id>` finds it. The reported program and directory are not used: the line is typed with
  the provider's own program into the retained directory.
- **Nothing to come back to.** A report that withdraws the last one, one that holds the program
  alone, as Qoder CLI's does, and Oh My Pi's without `--restore` say that the conversation shown is
  still empty. Then only the run table may name another: the command line and the session store would
  name one the person has left.
- **Anything else** counts as no report: an id outside the provider's grammar, as of a Pi session
  opened by its path, or words that bind none.

Pi reports nothing at a fresh start, only from its first message on. Codex reports only when it
draws in the terminal itself, and stays silent on Windows and with full access. A terminal gets the
token with which its programs report when it is created, so those in one that an earlier release created
stay silent too.

#### Run table

Most Agents leave a mark of the conversation a running process holds: a record named for the process,
a lock or a file it holds open, or a line in a log of their own. A mark counts
only for the published run's own process or one it started, since some Agents mark a child, at
most 32 from the latest sample: its process id is one of theirs, and the start it records, or the
time it was written, is that process's creation time or later, so a mark a dead process left
behind never names a later process that reuses its id.

Antigravity, AtomCode, Cursor, Maki and Oh My Pi tell by what they hold open. Each `agy` holds its
conversation's empty lock
file open for as long as it runs that conversation, but for one that opened what another `agy` had
open: it gets no lock and so no entry, also once the other has left, and a restart resumes the
conversation only in the terminal that had it first. Oh My Pi 19.6.1 holds the transcript of the
session it writes open from that session's first write until it leaves the session, its subagents'
transcripts a level deeper.

Codex 0.178.0 holds a lock file of its own for each thread it has open, but usually in the one
server it keeps in the background for every run of the account: only a run without that server, such
as one started with `--no-daemon`, holds its threads' locks itself. The run that found no server
started it, so it is among that run's processes, and is left out of them by the note Codex keeps of
it, `app-server-daemon/daemon.pid`. Of the others the Server reads
the log that every Codex of the account shares. Each interface notes there, under its own process
id, that it connected to the tool server of a thread it opened, moments after that thread's lock was
made, and each answer it showed whole, within milliseconds of when the thread's record has it, which
tells apart two interfaces that opened their threads at the same moment. Codex writes that log in
batches, so for some ten seconds it may not tell yet. From 0.180 on each interface keeps a log of
its own instead, which its process holds open and which notes only the answers. The last of them
names a thread that the interface may have left since, so a later [message](#last-message) tells
more.

On macOS and Linux the Server reads the open files of those same processes through `open_files_in`
and `open_files_beneath` in `orchbee-local-runtime`, each only while its process id still names the
process the Host sampled, compared before and after the read, so a later process that reuses the id
gives nothing. Windows names the processes that hold a file open, not the files a process holds
open, so there the Server asks who holds each lock through `file_holders`, among the locks another
handle holds locked now, of the 256 made last and at most 32, each holder compared by process id and
creation time. An answer costs Windows tens of milliseconds of processor time, so it stands until
the lock is released or its holder ends or takes another lock. Oh My Pi writes no lock, so on
Windows its run table tells nothing.

The logs that all of Codex, of Doubao, of Cline and of Grok share, and the one that each Copilot
keeps, grow with everything their programs do. Each is read once from its start, and from then on
only what was added since.

OpenCode, Kilo, MiMo Code and DevEco Code leave no mark, but give their terminal the title of the
session on their screen, `<program> | <title>`, one of more than 40 characters cut short. The run is
in the one session of its directory that has this title in the [database](#session-store), or where
none there has it, in the one of another directory. Two that have it tell nothing, and neither does
a session that has no title yet: its program then gives its own name alone.

`<data>` is the Agent's folder in the person's application data on Windows, and the one the Agent uses in
the home folder elsewhere.

| Provider id      | Record                                                                                                 | Admitted                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code`    | `<directory>/sessions/<pid>.json`                                                                      | `procStart` equal to the sampled creation time on Windows, else `startedAt` at or after it; with a transcript                                                           |
| `grok`           | `~/.grok/active_sessions.json`, `~/.grok/logs/unified.jsonl`                                           | of the sessions the process has open, opened at or after its creation, the one it opened last, or was sent a message in since by the log                                |
| `qwen-code`      | `~/.qwen/sessions/<pid>.json`                                                                          | an interactive (`tui`) entry started at or after the process's creation; one session only                                                                               |
| `github-copilot` | `~/.copilot/logs/process-<start>-<pid>.log`, `~/.copilot/session-state/<id>/inuse.<pid>.lock`          | the one that its log names last as the one on its screen, where it names none the one it locked last, beside `events.jsonl`                                             |
| `cline`          | `~/.cline/data/sessions/<id>/<id>.json`, `~/.cline/data/db/hub-events-hub-production.db`               | the newest the process started, named for a time since the run started, or the one it joined last in [Cline's background process](#clines-background-process)           |
| `kimi`           | `~/.kimi-code/sessions/<folder>/<id>/presence/`                                                        | the one session holding a `<pid>-<uuid>.json` marker of version 1 whose `startedAt` is at or after creation                                                             |
| `antigravity`    | `~/.gemini/antigravity-cli/presence/<id>.lock`                                                         | the one conversation lock the process holds open                                                                                                                        |
| `codex`          | `~/.codex/thread-writer-locks/<id>.lock`, `~/.codex/logs_<n>.sqlite`, `~/.codex/log/tui/<run>.<n>.log` | of the user threads whose lock the process holds open and that have a record, the one opened or written last; where it holds none, the one its notes in either log tell |
| `minimax-code`   | `~/.minimax/v2/sqlite/runtime-state.sqlite`                                                            | the conversation of the last turn a person began in the process, which each turn names                                                                                  |
| `mothx`          | `<data>/sessions/sessions.db`                                                                          | the same, of its interface's turns                                                                                                                                      |
| `amp`            | `last-threads/*-interactive-session.json` in `~/.local/share/amp` and each account's folder there      | the newest note since the run started that is named for the run's terminal: its device on Linux, the process that started the run elsewhere                             |
| `atomcode`       | `~/.atomcode/sessions/<folder>/<id>.lease`                                                             | the one lease the process holds, beside a conversation with a message                                                                                                   |
| `cursor`         | `~/.cursor/chats/<folder>/<id>/store.db`                                                               | the one chat whose database the process holds open, no subagent's                                                                                                       |
| `doubao`         | `<data>/logs/native/doubao-<date>.log`                                                                 | the conversation that an interface process named last, by its lines in the log that all share                                                                           |
| `jcode`          | `~/.jcode/client_sessions/<pid>`                                                                       | the id it holds, written at or after the process's creation, once that session has a record                                                                             |
| `kiro`           | `~/.kiro/sessions/<folder>/<id>/.lock`, `~/.kiro/sessions/cli/<id>.lock`                               | the one lock holding the pid, written at or after the process's creation                                                                                                |
| `letta`          | `~/.letta/logs/debug/<agent>/<begun>-<random>.log`, `<directory>/.letta/settings.local.json`           | the conversation named last in the one log begun within 15 s after the process's creation, or the [directory's last one](#letta-codes-first-conversation)               |
| `maki`           | `<data>/sessions/locks/<id>`                                                                           | the one lock the process holds open, once the session has a record                                                                                                      |
| `mastracode`     | `<data>/locks/<id>.lock`                                                                               | on Windows, the one lock holding the pid, written at or after the process's creation                                                                                    |
| `openclaw`       | `~/.openclaw/state/openclaw.sqlite`                                                                    | the conversation that came last to a screen since the run started, of the agent whose database the process has the lease of, or of the only interface there is          |
| `reasonix`       | `<data>/peers/live/<name>.json`                                                                        | the newest record of the pid: the name of its conversation's file                                                                                                       |
| `omp`            | `~/.omp/agent/sessions/<folder>/<file>.jsonl`                                                          | the one transcript the process holds open, named by its `session` line, on macOS and Linux                                                                              |

Claude Code and Copilot write no conversation before its first message and cannot resume a session
without one, so their records count only once it exists: Claude Code's
`<directory>/projects/<folder>/<id>.jsonl`, in the directory that holds the entry, the folder named for the record's `cwd` with each UTF-16 unit but
an ASCII letter or digit as `-` and a name past 200 characters found by its cut, and Copilot's
`events.jsonl`.

Kimi Code 2.10.0 writes a marker into a session's `presence` folder when a process opens that
session, holding `version`, `pid`, `hostname`, `startedAt` (the Unix milliseconds at which the
process started) and on Windows a `liveness` pipe name, and removes it when the process leaves the
session, including a switch inside its interface, or exits; a killed process leaves it behind, with
a `startedAt` before any later process that reuses its pid. Writing a marker rewrites the
`presence` folder, so only folders written since the run started are read.

Claude Code 2.1.322 writes `pid`, `sessionId`, `cwd`, `procStart` and other fields, removes the
entry when it exits normally, and leaves it behind when it is killed.

- **Admission.** The entry of a generation's published run counts only when all of these hold: it
  is the regular file named for the process's pid, at most 64 KiB, holding one JSON object without
  a repeated field; its `pid` is that pid; it was written by that process, as the units below
  show; its `sessionId` is valid in the `claude-code` grammar; and the transcript exists. Other
  fields are ignored.
- **Units.** The Windows Host samples a creation time with `GetProcessTimes`: 100 ns units since
  1601 UTC. Claude Code's native Windows build writes `procStart` as that same count in decimal, and
  on Windows an entry counts only when its `procStart` is a string equal to it, digit for digit.
  Its PowerShell fallback writes CIM creation ticks, local and microsecond-precise, and its POSIX
  build writes `ps -o lstart` text; neither ever equals a sampled value. On macOS and Linux Claude
  Code is that POSIX build, so there an entry counts by its `startedAt` instead (`START`): the Unix
  milliseconds at which the process wrote it, which must be the sampled creation time or later. An
  entry a killed process left behind was written before a later process with its pid started, so it
  gives none. A macOS 2.1.201 entry's `startedAt` was 1.1 s after its process started.
- **Coverage.** A `claude` the person typed is covered like a board start, since identity and the
  published run do not depend on who started it.

A capture that meets an entry while Claude Code rewrites it may read nothing for that Presentation
at that capture. Claude Code 2.1.357 on Windows rewrites `sessionId` at once when the process goes to
another conversation (`/clear`, `/resume`, `/branch`), and later captures follow it.

##### Letta Code's first conversation

Each Letta Code begins a log as it starts. There it names the conversation of every message and
every one that comes to its screen, except the one that an agent begins with. That one is told by
the directory's note of the conversation shown last, when it was written after the last name in the
log, and only while no other Letta Code runs in the directory, as all there write the same note.
Where the logs are switched off that note alone tells.

##### OpenClaw's Gateway

An interface without a Gateway has its agent's database to itself, and the note of the conversation
on its screen too. Those that work through one Gateway share a note for each agent, so it tells for
the only interface there is, and with more than one the [last message](#last-message) tells them
apart: each writes it within a third of a second of the Enter that changed the conversation.

##### Cline's background process

The first Cline that starts keeps its sessions itself and leaves a background process, which holds those
of every later one: their records name that process and not the run's. It notes what it does in the table
`hub_events`, with the pid of each interface that joins it and with each session that one opens, joins and
leaves, so the last one joined and not left is the run's.

#### Last message

Many Agents leave no mark of their process but date each message of the person in their store, and the
Host notes [when Enter was pressed](../../terminal-host/docs/runtime-model.md#times-of-enter) in each
terminal. A message dated just after a press in one terminal alone was sent to the run there, which is then
in the session that holds it. Runs that share a directory are told apart by this, and a session begun or
opened again inside the Agent is followed from its first message on.

`told` in `orchbee-agent-records` matches all runs of one Agent on this computer together:

- **One press, one message.** A message is dated after its press: within 250 ms by most Agents, and within
  2.5 s by one that has only just started or on a busy computer. Sessions of the run's own directory are
  looked at before those of others. A message that may have come from more than one terminal waits until
  the others have theirs.
- **Without a press.** A message that the command line gave goes to the only run in its directory that
  started at most 15 seconds before, while that run is in no session.
- **Another run's session.** Some Agents date a message that was typed while they worked only when they
  send it on, which may be just after a press elsewhere. A session that another run is in is therefore
  taken over only with the second such message in a row.
- **Copies.** Messages of the same time in several sessions, as a fork leaves them, only confirm the one
  the run is known in.
- **Otherwise** every run stays where it is known. A session told this way stands until as much tells
  another: a neighbour that comes or goes does not change it.

Of the messages only the time, the session, its directory and, for Gemini and Qoder CLI, a hash of the
words leave the reader. At most the 32 sessions written last are read, each from its last 4 MiB and only when it
has changed.

| Provider id                          | Messages                                                                                                            | Time                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `codex`                              | the records of the [session store](#session-store) and the locks of the threads                                     | in the id of the turn it began, a UUID of version 7; that of the lock where a thread was opened again                            |
| `pi`, `prime-agent`                  | the files of the [session store](#session-store)                                                                    | a user message's `timestamp`                                                                                                     |
| `omp`                                | the same                                                                                                            | the same, and the line it writes when a session is begun or opened again                                                         |
| `droid`                              | the same                                                                                                            | that of a user message typed in its interface                                                                                    |
| `gemini`, `qodercli`                 | the same, and the project's `logs.json`                                                                             | at Enter, by the same words in `logs.json`; Gemini also notes when a session is opened again                                     |
| `cursor`                             | `~/.cursor/chats/<folder>/<id>/prompt_history.json`                                                                 | when the file was written, which is at Enter                                                                                     |
| `opencode`, `kilo`, `mimo`, `deveco` | the database of the [session store](#session-store)                                                                 | in the message's id                                                                                                              |
| `letta`                              | `~/.letta/logs/debug/<agent>/*.log`                                                                                 | that of the line on a request with a message, or on another conversation that comes to its screen, but for the agent's first one |
| `devin`                              | `<data>/cli/sessions.db`                                                                                            | that of a message marked as typed by the person                                                                                  |
| `hermes`                             | `~/.hermes/state.db`, on Windows `AppData\Local\hermes\state.db`, and that of each folder in `profiles` there       | when its turn starts                                                                                                             |
| `codebuddy`                          | `~/.codebuddy/projects/<folder>/*.jsonl`                                                                            | in the message's id, a UUID of version 7; the line its `/resume` and `/clear` write names the other session                      |
| `command-code`                       | `~/.commandcode/projects/<folder>/*.jsonl`                                                                          | its `createdAt`                                                                                                                  |
| `mastracode`                         | `<data>/mastra.db`                                                                                                  | its `acceptedAt`, in a thread that can be [opened again](#rows)                                                                  |
| `muse`                               | `~/.local/share/muse/sessions/<year>/<month>/<day>/<id>/session.jsonl`                                              | when its turn starts, or when it was queued                                                                                      |
| `openclaw`                           | `session_nodes` in the database of each agent that a process has open, and the notes of its [run table](#run-table) | when the Gateway took it, or when another conversation came to a screen                                                          |
| `snow`                               | `~/.snow/sessions/<project>/<day>/*.json`                                                                           | its `timestamp`                                                                                                                  |

What this cannot tell: a session opened again inside the Agent until the first message in it, except
where the Agent writes that down or shows the session's [title](#run-table) in its terminal's, and a
message sent with another key than Enter.

#### Session store

What is left is the store in which an Agent files its sessions. The run's session is the one session the
store holds for the run's directory written since the run started, with one second of slack for
Agents that write whole seconds. Two or more give none, since the run may have gone on from one to
another. Where there is none, and where another published run of the same provider shares the
directory, whose sessions could be either run's, the session the run is [known](#carry-forward) in
stands. Once such a run left, only what was written at least five seconds later counts, and for a run
that is older than the Server's watch of its terminals only what was written since, as nobody saw who
left before. Codex's own server closes a thread up to a minute after its last run left, so there only
a thread that is open or was written 65 seconds later counts. OpenCode 2.x keeps one file for all its
runs, so once another one left the directory it counts only while no other OpenCode runs anywhere.

Only folders and files written since the run started are read, so a session reopened inside the Agent
from an older folder is not seen. Codex is the exception: its locks name the threads open now and
since when, so a thread opened since the run started counts wherever its record lies, found by the
day its id begins with, and once one of the directory's threads is open, those that are closed do
not count. Directories compare without a trailing separator and, on Windows, without regard to case
or separator.

| Provider id                                                          | Store                                                                | Session                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `codex`                                                              | `~/.codex/sessions/<year>/<month>/<day>/*.jsonl`                     | a user thread's leading `session_meta`: `payload.id` in `payload.cwd`           |
| `pi`                                                                 | `~/.pi/agent/sessions/<folder>/*.jsonl`                              | the leading line that carries `id` and `cwd`                                    |
| `omp`                                                                | `~/.omp/agent/sessions/<folder>/*.jsonl`                             | as Pi                                                                           |
| `prime-agent`                                                        | `~/.prime/agent/sessions/*.jsonl`                                    | as Pi, no subagent's                                                            |
| `maki`                                                               | `<data>/sessions/*.jsonl`                                            | as Pi                                                                           |
| `droid`                                                              | `~/.factory/sessions/<folder>/*.jsonl`                               | as Pi                                                                           |
| `qodercli`                                                           | `~/.qoder/projects/<folder>/*.jsonl`, `~/.qoder-cn/projects/…`       | the first line's `sessionId`, in the first of its `directories`                 |
| `kimi`                                                               | `~/.kimi-code/sessions/<folder>/session_<id>/state.json`             | its `id`, equal to the folder name, in its `cwd`                                |
| `gemini`                                                             | `~/.gemini/tmp/<project>/chats/session-*`                            | a `main` session's `sessionId`, the project being the one `projects.json` names |
| `antigravity`                                                        | `~/.gemini/antigravity-cli/cache/last_conversations.json`            | the directory's conversation, while its `presence/<id>.lock` is that recent     |
| `opencode` 2.x                                                       | `~/.local/state/opencode/latest/tui/tabs.json`, when that recent     | the `sessionID` of the directory's only tab                                     |
| `opencode` 1.x                                                       | `~/.local/share/opencode/opencode.db`                                | the `id` of a `session` row, in its `directory`                                 |
| `kilo`, `mimo`, `deveco`                                             | `~/.local/share/<name>/<name>.db`, the name `mimocode` for MiMo Code | as OpenCode 1.x                                                                 |
| `cline`                                                              | `~/.cline/data/sessions/<id>/<id>.json`                              | the `session_id` of an interactive `cli` session, in its `cwd`                  |
| `minimax-code`                                                       | `~/.minimax/v2/sqlite/runtime-state.sqlite`                          | the `session_id` of a `local_runtime_sessions` row, in its `workspace_dir`      |
| `amp`                                                                | the notes of its [run table](#run-table)                             | the thread shown last in the directory, or in the repository it lies in         |
| `letta`                                                              | `<directory>/.letta/settings.local.json`                             | the last conversation there, which a Letta Code that starts opens by itself     |
| Every other one with [messages](#last-message) that name a directory | as there                                                             | a session with a message in the directory                                       |

A Gemini that starts adds a summary to the session its directory had before. A Gemini session
therefore counts by the last `lastUpdated` in the last 64 KiB of its file, never by the file's own
time.

A session that Cline's [background process](#clines-background-process) holds counts from when it began,
as its name tells, since the run had the directory to itself; one of Cline's editor extension has
another `source`. On Windows that process is one of the first run's own too, so the
[run table](#run-table) leaves out what it holds: it is the one that keeps
`~/.cline/data/locks/hub/production.json.instance.lock` open.

OpenCode 1.x and the Agents that stem from it keep the sessions of all their programs in one table. A row counts while it is
not archived and has no parent, as a subagent's has, no permissions of its own, as one of
`opencode run` has, and no metadata, as one of Kilo's editor extension has. DevEco Code's helpers work in
copies that only their titles tell. An interface that starts
where a repository was made since takes the directory's earlier sessions into the new project and
gives each a new time, so one made before the run started counts only when it was written ten
seconds after that start. A session that OpenCode's desktop or web application, or another program
of its server, writes in the directory looks like the interface's, and is taken for it while that
has none.

MiniMax Code's desktop application, its ACP server and `mcode exec` keep their conversations in the
same table, and no row tells which program wrote it. Each program holds a lease in
`~/.minimax/v2/runtime-owner-leases` while it runs. A row therefore counts only when it was written
after every program but the published runs' own had ended, and only while the run itself holds a
lease there, since one with another data folder keeps its conversations elsewhere. It must also be
one a person holds: of version 3, of the kind `conversation`, visible, not archived, without a
parent, and not marked interrupted, as a MiniMax Code that starts marks, with a new time, each one
that another left at work.

The Server reads these databases from their files alone: it takes no lock and writes nothing.

#### Command line

The Host's process sample carries each process's command line. At each committed sample the Session
coordinator keeps the published run's arguments after its program, read from the row with that
run's pid and creation time, unless process identity finds that the row runs once without an
interface: `agent_arguments` in `orchbee-agent-observation-protocol` gives exactly
the arguments the provider's mode grammar classified, so no runtime, launcher or wrapper token is
ever read. A capture admits a conversation id from them only when all of these hold:

- the arguments come from the generation's published run, as above;
- the option or subcommand that binds the id is in the provider's row of the binding table;
- exactly one id is bound;
- the id is valid in the provider's grammar.

`binding` in `conversation_ids.rs` is that table. A row also names the options that void every
binding: those that continue the latest conversation, fork a new one, open a picker or start a
conversation in a place of its own, such as a new worktree. Any of them gives none, since the
process may hold another conversation than any bound id.

- **Forms.** A long option binds as `--name <id>` or `--name=<id>`, a short one as `-n <id>` only;
  `-n=<id>` gives none. A value that begins with `-` is no id. Every other option skips the value
  its provider's mode grammar gives it, so another option's value is never read as an id, and
  nothing after `--` is read. Codex's `fork <id>` binds nothing, since it opens a new conversation.
- **Letta.** A bound `default` with exactly one `--agent` or `-a` value is the stored
  `default:<agent>` key.
- **Ambiguity.** Two bindings give none, even of one id. An unknown or ambiguous form gives none,
  never an error.
- **Coverage.** A command line the person typed counts like an Agent start's: a hand-typed
  `codex resume <id>` gives that id. An Agent start gives Grok, Gemini, Qwen Code, Copilot and Pi a
  fresh `--session-id <uuid>` unless the caller's arguments already choose a conversation
  ([Windows Agent start](../../orchbee/docs/windows-agent-start.md#launch-time-conversation-ids)),
  so those runs carry an id from their first sample; what the Server [knows](#carry-forward) of it
  ends with the process. An Agent that starts as a new Tab's or split's first command gets the same
  id from the Server, which composes the arguments from the shared startable Agent catalog; its
  process tree and command line are a typed start's, so every source reads it the same way. Claude
  Code starts without one, because its run table follows the conversation it holds.
- **Unlisted options.** An option outside the provider's mode grammar, as a newer release may have,
  leaves the run unclassified, as a word the grammar cannot place does, until the Agent's
  [interface shows](agent-canonical-model.md#process-identity-state). The Panel shows the run from
  then on, and every source of this section tells its session too.
  What the option takes is not known, so a resume does not repeat it, and a word after it counts as
  a positional argument.
- **Stale ids.** The command line names the conversation the process started in. When the person
  switches conversation inside the Agent (`/resume`, `/new`, `/clear` and the like) and none of the
  sources above it tells of the switch, the next restart reopens the conversation the process started in,
  which still exists: stale, never a prompt.
- **Platform.** The Hosts report command lines as their system keeps them, and identity splits each
  by the rules of the Host that wrote it, whichever computer reads it.

### Conversation records

A Client that shows the conversation of a Panel's Agent asks the Server which record that Agent
writes now, on the Panel Agent `conversation` stream that
[`schemas/workbench`](../../../schemas/workbench/README.md) declares. The Server answers from the
same published run and the same run table and session store sources, read again only while such a
stream is open, at most once a second for it, and once more as soon as the run has ended; it never
reads them for this otherwise, and it names files without reading any conversation. For a terminal
on another machine that machine's `orchbee-files` process reads them, asked by the run's processes
as the terminal's samples tell of them, and tells the Server when they say something else; the
stream waits for none of it, and keeps its last answer while the machine is out of reach. Where a
source cannot tell the run from another run of the same Agent in the same directory, it names
nothing rather than guess. The Server admits the files process's follow and reads of exactly that
record, or a file in its folder, for that Client's connection while the stream lasts. Locating a
record changes nothing that capture, retention or delivery reads.

### Carried options

A live reference keeps the published run's own launch options, so a resume reopens the
conversation as the person started it: `claude --model sonnet` resumes as
`claude --resume=<id> --model sonnet`. They come from the arguments the
[command-line](#command-line) source reads, through the provider's mode grammar, whichever source
named the session, and only while the run's provider is the reference's. A run whose command line
cannot be read keeps those of the line that started it, if the Server typed or composed that line,
else those its own [report](#the-agents-own-report) keeps. They are typed after the resume tokens.

- **Kept.** The grammar's options with their values, its optional-value options and its flags. One
  that takes several words keeps all of them or is dropped. An
  alias or function that adds options, such as one expanding `cc` to `claude --model opus`, leaves
  them on the Agent's own command line, so they are kept too. An option repeated with the same value
  is kept once, in its last place, since such an alias adds its own again with every resume.
- **Dropped.** Positional words and everything after `--`; every option that binds or voids a
  conversation, as the binding table lists, and Letta's `--agent`; every option of that start alone,
  which gives a first message or something with it, names the new conversation, or says how to make
  a new checkout or sandbox; every option the grammar does not list; the settings that Orchbee names
  to [every run of Antigravity](../../orchbee-worker/README.md#antigravitys-limits); an option
  missing its value; and any option whose tokens break the [token rule](#tokens-and-quoting). A list
  longer than 32 tokens or 1024 bytes in all is dropped whole.
- **Never a secret.** An API key, a token, a password or a request header is neither saved nor
  typed, whether an option takes it or a setting such as Codex's `-c name=value` gives it. An Agent
  that was given one on its command line comes back without it, with the credentials it stored or
  finds in its environment.
- **Retention.** The checkpoint row keeps them as `arguments`, and a delivered reference carries
  them forward with its tokens, so every later restart types them again.

### Configuration directory

A person with two accounts of Claude Code or Codex mostly keeps a configuration directory for each
and gives a run the other one in `CLAUDE_CONFIG_DIR` or `CODEX_HOME`, by a function or alias of
their own. It holds the account, the settings and mostly the conversations. Resumed without it, the
Agent does not find the conversation or, where both directories share their conversations by a link,
goes on with it in the wrong account. So a reference keeps the directory of a run that did not use
its Agent's usual one.

- **Told by the files.** They are read in the directory that the reading process's own variable
  names, in `~/.claude` or `~/.codex`, and in every other folder of the home whose name begins with
  that, such as `~/.claude-work`. Claude Code writes a run's entry in the directory the run uses.
  Codex makes the lock of its thread there, and keeps its logs there; where only a message, the
  command line or the store tells the thread, it is the directory in which that thread is open, else
  the one it was written in last. Whichever source then names the session, the directory stays the
  run's.
- **The usual one is never named**, neither in the row nor in the line: given `~/.claude` by name,
  Claude Code looks elsewhere for its sign-in than without.
- **Typed for that run alone**, in front of its program and behind the change of folder, so the
  shell goes on with the value it had:

  | Shell                            | Words                                                                                                      |
  | -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
  | PowerShell                       | `& { $usual = $env:<name>; $env:<name> = '<directory>'; try { <line> } finally { $env:<name> = $usual } }` |
  | cmd                              | `%ComSpec% /d /c "set <name>=<directory>&& <line>"`                                                        |
  | zsh, bash, fish and other shells | `<name>=<directory> <line>`                                                                                |

  The Server does not know the function that started the run, so what else that set is not repeated.

## Carry-forward

Not every run tells its session at every capture: several providers stay silent after a resume until a
prompt or run starts (the table's "Re-reports" column), some write a title over their command line,
and the last message and the session store tell only of what was sent or written. The Session coordinator
therefore knows each published run's session, by the run's process id and creation time, until that
process ends. It learns it from:

- **A typed line.** A resume, once the send's admission took the pending reference, and an Agent start
  whose arguments name a session, once the shell marks its command, open a session in one exact
  Terminal generation. The first run published there is in it when it is that provider's and its own
  arguments end with the typed tokens, or the shell's latest command is that very line, still running.
  Any other run drops it, so a manual start of the same provider never inherits a failed resume. While
  only the shell's marks can tell and none was read since the line went in, as of an Agent that draws
  from its start, the run waits for them undecided. Nothing is written before a run is in it, so a
  resume that fails fast is never typed again.
- **A capture**, which notes what each run told.
- **The Server it replaced.** The references of the terminals a Server takes over stay pending until
  its first sample of each. Then one goes to the run its predecessor had recognized there, while that
  very process still is there, and is dropped with it otherwise.

A capture uses it in this order:

1. The session a typed line opened stands until a hook candidate, the run's own
   [report](#the-agents-own-report), its [run table](#run-table) or a [message](#last-message) tells one.
   From then on the capture rule decides.
2. Otherwise the capture rule decides, and what it gives is what is known from then on: nothing, where
   the run was asked and tells none, as Claude Code after `/clear`.
3. Where no message and no session store tells one, or the run could not be asked, as while
   [another machine](#another-machine) has yet to tell or samples cannot name it, the known one stands.

A session that only the store told is forgotten once a run of the same Agent turns up that had started
by then, since it may be that run's. A binding or generation change drops what a typed line opened but
no run took, and with the setting off nothing is written.

Stale ids stay harmless:

- If the Agent exits and a new session starts without a report, the process is gone, and what was
  known of it with it.
- If the conversation switches inside the process and nothing tells of it yet, as of one opened
  again in Command Code without a message since, the next restart reopens an older conversation that
  still exists. That is never a prompt.
- A later report decides at the next capture, a few seconds away. A report that appears and ends
  between two captures can leave the old id, which is stale but harmless.

## Delivery

Orchbee types the provider's own resume command into the restored shell, the way Herdr does, instead
of launching the Agent as the terminal's program: the shell
[the terminal was created with](workbench-checkpoint.md#terminal-programs), else the default
program, or the System shell where that comes to no shell's prompt, as one that connects elsewhere.
The shell survives the Agent's exit, profile `PATH`, `.cmd` or `.ps1` shims and the startup files of
zsh, bash or fish resolve as when the user types the command, and the run prefix gives the resumed
run a token, so the next capture finds it like any other run, or keeps the delivered reference while
the provider stays silent ([carry-forward](#carry-forward)). Launch programs and the
restored-program policy stay unchanged.

The Host's own launch record for the terminal's root, the `launchKind` of its process sample,
chooses the line. The root's command line is read only for a shell the Host marks nothing of.

| Launch kind                                                     | Typed line                                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Managed PowerShell: `powershell` or `pwsh` with prompt marks    | `<#orchbee-run:<token>#> & (Get-Command '<program>' -ErrorAction Stop \| Select-Object -First 1) '<arg>' …` |
| Interactive cmd with prompt marks                               | `<program> <arg> …`                                                                                         |
| Managed zsh, bash or fish: the Host's startup with prompt marks | `: orchbee-run:<token>; <program> <arg> …`                                                                  |
| Another program that comes to a shell's prompt                  | The line of an [unmarked shell](#unmarked-shells).                                                          |
| Any other program                                               | Nothing: the reference is given up.                                                                         |
| None: the Host predates the prompt gate                         | Nothing: the reference is given up as `terminal-too-old`.                                                   |

Where the shell does not stand in the retained directory, because its startup took it elsewhere or
nothing tells where it stands, the line goes there first, behind the same run prefix:
`Set-Location -LiteralPath '<directory>' -ErrorAction Stop; …` in PowerShell,
`cd /d "<directory>" && …` in cmd and `builtin cd <directory> && …` in zsh, bash and fish. Resuming
elsewhere fails for Claude Code, whose session lookup is per project, misplaces Codex, and for other
providers changes the outcome where the [table](#rows) says so. Only a directory cmd cannot be told,
one with a `%`, leaves the line as it is.

Into a shell with prompt marks the line is an idle-prompt send, as an Agent start's is: the Host
types it only while the root shell waits at a fresh, empty, marked prompt, and otherwise refuses
with `prompt-unconfirmed`, having typed nothing
([prompt-gated input](../../orchbee/docs/windows-agent-start.md#prompt-gated-input)). The records
are one paste of the line, then Right for PowerShell, then Enter, as an Agent start types them. The
token is 16 bytes of operating-system entropy as 32 lowercase hex digits; without entropy the
reference is skipped. Managed PowerShell, zsh, bash and fish strip the prefix, echo the token in the
command's start and finish markers and keep the line out of history, as for an Agent start
([Agent start](../../orchbee/docs/windows-agent-start.md)). A word the shared quoting cannot type,
which no id grammar admits, skips the reference.

### Unmarked shells

The Host marks nothing of Git Bash on Windows, of Nushell, elvish and other shells, nor of a cmd or
PowerShell that is given a command of its own first, as the prompts of Visual Studio and Anaconda
are. Its gate cannot confirm their prompt, so the driver goes by what each look shows. The shell
seems to stand at its prompt while

- the terminal's program is a shell given nothing to run, or cmd with `/K` or PowerShell with
  `-NoExit`, by the row of the root in the process sample;
- only such shells and the console host hold the terminal. A program that left it, as an
  `ssh-agent`, hinders nothing, while one of the startup that still asks or works does;
- the cursor is visible and waits behind a text in its row, outside a full-screen view.

Once that has stood for a second with the cursor in the same place behind the same row, the line is
sent without the gate. Waiting matters: Git Bash loses what is typed while it still starts. Anything
else the look shows means that the shell still starts, whatever seemed to be its prompt before. Of
several shells the innermost one reads the line, so it is written for that: for PowerShell and cmd
as above without the run prefix, for every other shell as `cd '<directory>'; <program> <arg> …` in
the words all of them read alike, a Windows directory with slashes. It always goes to the retained
directory first, since Git Bash's processes keep the directory they started in, and PowerShell and
Nushell theirs, whatever directory the shell is in; a directory with a `'` cannot be told and leaves
the line as it is. Where a Client wrote to the terminal before, the key that empties the line goes
ahead: Escape in cmd and PowerShell on Windows, elsewhere Ctrl+U.

Nothing marks the line's command, so only its arguments tell which run it
started ([carry-forward](#carry-forward)).

### Startup

Startup reads `terminal.restore_after_restart` once, from the settings the Server loaded. Off discards
every pending reference and starts no driver. A Presentation whose directory is unavailable is
held without launching and keeps its reference
([held restore](workbench-checkpoint.md#held-restore)); see [Retry](#retry). The remaining
Presentations with a pending reference, in restoration order with their retained directories, are
the driver's candidates. The driver starts after the restored terminals launch and the process
observer starts, before any Client listener opens.

### Retry

While the setting is on, a Retry that starts a held Panel's shell in its saved directory hands a
still pending reference to the driver under the registry and coordinator locks it committed the new
binding under. The candidate joins the running driver, or, when the driver already ended in this
Server lifetime, starts a new run. A run ends in the same critical section that finds nothing left
to look at, so a handed-over reference is never left unattempted while the Server runs. Its first
look waits one second from the Retry so the Client can size the new terminal, then it follows the
same gate, spacing, readiness, guards and consumption as a startup candidate. Start in home folder
consumes the reference instead. A stopping Server refuses the handover, and the final capture
carries the reference.

A terminal that [starts again on another machine](../README.md#remote-node-loss) in the folder it
was last in hands its reference over in the same way. Where its machine is lost once more before the
line went in, the candidate of the next terminal takes the place of the earlier one, which leaves it
the reference.

### Gate, order and spacing

- **Gate.** The first successful Client viewer attachment of this Server lifetime opens the gate,
  or the first `returning` answer to a Client that shows a conversation in its terminal's place and
  so attaches no viewer; the process observer's own viewers never do. The driver then waits one
  second so Clients can size what they show. With no Client, nothing is typed and the references
  carry over.
- **Order.** Terminals a Client viewed either way go first, then the rest, each group in
  restoration order. Deliveries are at least 250 ms apart.
- **Readiness.** The driver looks at its candidates in turn, so a shell that is slow to start, or
  whose startup asks the person something, holds up no other: every 250 ms during a candidate's
  first 10 seconds, then every second. Each look reads the terminal through the process observer's
  on-demand lane, which keeps every temporary viewer serialized with the periodic samples, or on
  another machine in
  [one request beside them](agent-report-model.md#periodic-windows-sampling-owner): one fresh frame
  for the shell's report and reported directory, then one process sample, whose root directory
  stands in when the shell reports none. Every wait, a refused send's included, sleeps on the
  driver's own thread, which holds no lock and no shared channel, so neither the Server's dispatch,
  the Worker channel nor anyone's typing waits for it; stop and a Retry wake it.
- **Time.** A shell has 60 seconds to let the line in from the look that found it had shown a
  prompt: its report says that it stands at one or runs a command, or the Host's gate refuses for a
  reason that only a shell with a prompt has. One that has shown none yet has 30 minutes from its
  first look, since the person may answer its startup later. A terminal out of reach is looked at
  for as long, and then keeps its reference.
- **Not viewed.** A Panel no Client viewed resumes at its current geometry, 80x24 if no Client sized
  it. The Agent redraws its live region at the next resize; transcript already printed stays
  wrapped.

### Guards

Before every read, under the registry and coordinator locks, the reference must still be pending,
the Presentation must keep the binding it had when the driver took the candidate (at the driver's
start, or at the Retry) and the started Terminal generation of its first look, no Client input may
have reached that terminal since a look found that its shell had shown a prompt, and its shell must
not have echoed any command. What a Client sent before answered the shell's startup. Client input is
typed bytes, key and text input and pastes on a controller, and every Client send; focus, mouse
reports and resizes are not. Notes about Client views and input are taken while their paths hold the
coordinator lock.

Each read then decides:

| Shell report        | Process sample             | Decision                                                                                   |
| ------------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| Running             | Any                        | Wait.                                                                                      |
| Any                 | No sample                  | Wait.                                                                                      |
| Any other           | Launch kind is another one | By the rule of [unmarked shells](#unmarked-shells); give up where the program is no shell. |
| Any other           | No launch kind             | Give up: terminal too old.                                                                 |
| At prompt or silent | A shell with prompt marks  | Try the gated send.                                                                        |
| No frame            | A shell with prompt marks  | Wait.                                                                                      |

A shell's report is only a sign that a send is worth trying; the Host's gate decides, typing only at
a fresh, empty prompt it confirmed. The gate also knows exactly whether a program holds the
terminal. The sample cannot tell that from a program that only stays beside the shell, as the helper
of a prompt theme does for as long as its shell runs, so what else it lists decides nothing. A
silent shell is tried too: the Client viewing a restored Panel resizes it within the settle, and the
console host's repaint, or zsh's and bash's redraw of the prompt line, erases the prompt's marks
from every later frame while the Host's gate still holds that prompt. A creation's Agent start
delivery does not count silence; a [typed start](agent-start-delivery.md#typed-start), whose
terminal already ran and may have been repainted, tries a silent shell too.

The shell stands in the retained directory, or the line [goes there first](#delivery). Its directory
is the reported one, else the root's, and is compared by the rule of the platform the terminal runs
on: this computer's, or the one a remote machine's link reported, before which no directory is read
there. On Windows the two compare ASCII case-insensitively with one trailing separator trimmed,
except a drive root's. On macOS and Linux they are equal byte for byte after one trailing `/` is
trimmed, except the root's, or, on this computer only, both are absolute and name the same existing
directory by device and inode, as zsh, bash and fish decide whether `$PWD` still names the current
directory; a link, the `/private` spelling macOS gives `/tmp` and `/var`, and another case on a
case-insensitive volume therefore match.

On a try, the send's own admission checks every guard again under its locks and takes the
pending reference before any record leaves, so an input admitted before that point refutes the
delivery and one admitted after it follows the typed line.

The Host answers the gated send:

| Answer                                                          | Then                                                                                                     |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Accepted                                                        | Sent; the reference is carried.                                                                          |
| `prompt-unconfirmed`, `input-pending`, and a Client wrote there | Skipped and consumed: the person uses the shell.                                                         |
| `prompt-unconfirmed`, `settling`                                | The reference goes back to pending; after the Host's 100 ms quiet period the guards and reads run again. |
| `prompt-unconfirmed`, any other state                           | The reference goes back to pending until the next look.                                                  |
| The Host lacks the gate                                         | Given up as `terminal-too-old` at once; never retried and never sent ungated.                            |
| Any other failure, or partial progress                          | Skipped and consumed.                                                                                    |

A refusal typed nothing, so trying again is safe. A candidate whose time is over gives up as
`prompt-unconfirmed` where its shell had shown a prompt and as not ready where it never did, or is
skipped where a Client wrote into it.

### Consumption

A reference is consumed, without retry in this Server lifetime, by Client input at the prompt, an
observed command, a changed binding or generation, a Presentation that is gone, an unsupported or
too-old shell, the end of its time, unavailable entropy, a session its Agent
[could not open](#rows), and every attempted send except a gate refusal that typed nothing, which
puts it back for the next look. It stays pending, for the next checkpoint to carry, when its
terminal stays out of reach or the Server stops first. The driver stops and joins early in clean
stop and startup abort, while the Worker still runs, so the final capture carries every reference
not yet attempted.

### Failures

| Case                                                                 | Behavior                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Retained directory missing at restore                                | Held with its reference; Retry resumes it, Start in home folder consumes it.          |
| Another machine does not find the retained directory, or cannot tell | Pending while the terminal [awaits it](workspace-terminal-directory.md#remote-nodes). |
| Shell stands in another directory when ready                         | The line goes to the retained directory first.                                        |
| Shell slow to start, or asking the person something                  | Typed once it is at its prompt, for up to 30 minutes.                                 |
| Provider not on `PATH`                                               | The shell prints its own error and stays; no run binds, so no capture writes it.      |
| Session gone, such as a deleted transcript                           | The provider errors and exits, or opens an empty or new session; the shell stays.     |
| MiMo Code's session gone, or a thread an older Mastracode left       | Consumed; nothing typed.                                                              |
| The shell cannot be told the run's configuration directory           | Consumed; nothing typed, since the Agent would go to another account.                 |
| A Client wrote at the prompt, or a command ran                       | Skipped and consumed.                                                                 |
| Prompt never confirmed in time                                       | Given up with a notice; nothing typed.                                                |
| Terminal started by an older Orchbee                                 | Given up with a notice; nothing typed.                                                |
| No Client before stop                                                | Nothing typed; the references carry over.                                             |

### What Clients show

In a Panel that shows its terminal a success shows nothing new: the Panel shows the typed line and
the provider's own output or error. One that shows a conversation the Server locates never shows the
shell: from the restart until the Agent is in its conversation the
[`conversation`](../../../schemas/workbench/README.md) stream answers `returning` with that
conversation's record, which the Client shows with the Agent starting, and the Presentation keeps
the conversation's title. The answer ends early once the driver gives the reference up or has looked
for 60 seconds without typing, so that the person can see what the shell waits for, and once the
typed line ends without an Agent or another Agent runs there; with none, it is `left`, and the
Client offers to open the Agent in the conversation again. Sidebar Agent rows appear through
ordinary observation once the Agent starts.

A give-up the person could not tell from the screen publishes a one-shot fact on the Presentation,
`agentNotResumed { at, providerId, reason }` in the
[Workbench snapshot](../../../schemas/workbench/README.md): the give-up's Unix milliseconds, the
provider and the reason. Both Clients show it as a 4-second status notice, the TUI's status line
and the GUI's notice with the same words, an identical notice already showing keeping its time:

| Reason               | Given up for                               | Notice                                                                                                   |
| -------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `prompt-unconfirmed` | No confirmed prompt in time, another shell | "{Agent} conversation not resumed: the shell was not at its prompt, so nothing was typed."               |
| `terminal-too-old`   | No launch kind, or a Host without the gate | "{Agent} conversation not resumed: this terminal was started by an older Orchbee, so nothing was typed." |

Client input, an observed command, a changed binding, a gone Presentation, a session its Agent could
not open, unavailable entropy and a failed send stay quiet: the person caused or sees them, or no
notice can help. The fact is runtime-only, never checkpointed, and leaves only with its binding: a
rebind, the Presentation's removal or a Server restart. No timer clears it, so each published fact
advances the revision exactly once and a refusal or a returned reference never does. A Client shows
each fact once, keyed by Presentation and time, and only within 60 seconds of `at` by its own clock,
so a Client that connects later says nothing.

## Setting

`terminal.restore_after_restart` defaults to on and also turns on
[terminal output replay](workbench-checkpoint.md#terminal-output-replay), which skips a
Presentation whose Agent resumes. The Server reads it from the Session's last valid
settings before every capture, outside every lock, and once at startup to decide resuming. Off
writes no row, pending ones included, and at startup discards every pending reference and types
nothing. A `config.toml` that stops parsing keeps the last valid value; a Session before startup
installs its configuration reads as off. The
[settings registry](../../../crates/local-runtime/README.md#published-key-file) owns the key.

## Invariants

- At most one delivery per retained reference per Server lifetime, only into the restored Terminal
  generation of its own Presentation.
- Rows are unique by Presentation and by `(provider, sessionId)`; each has a directory row; every id
  is valid in its provider's grammar.
- A typed resume binds the id to a value-taking option or a resume subcommand, and its carried
  options hold no positional word or prompt option, so it never sends a prompt.
- A live reference comes only from the capture rule, or from what is known of the live process that
  holds it: the line that started it, an earlier capture, or the Server this one replaced. The
  capture rule's process source admits only the report or the run table entry of the published run's
  exact process or one it started, the session of a message that a press of Enter in its terminal alone
  explains, the one conversation id bound on that run's command line, or the
  sole session its Agent's store holds for the run's directory since the run was alone there.
- When Enter was pressed stays in the Host and the Server's memory: it reaches no Client, log or file.
- With the setting off, no row is written and nothing is typed.
- Delivery happens only when all of these hold: the setting was on at startup, the binding and
  Terminal generation are unchanged, no Client input reached that terminal since its shell showed a
  prompt, no command was observed, and the Host confirms the prompt and types the line itself. Only
  a shell the Host does not mark gets its line without that, once it has seemed to stand at its
  prompt for a second with nothing but shells in its terminal.
- A shell not known to stand in the retained directory is taken there before its Agent starts.
- A give-up with a notice costs one Workbench revision; a quiet give-up, a refusal, a retry and a
  returned reference cost none. The notice names the provider and the reason, never the session.
- Native session ids never reach logs or notices, and no Client but one that asks for the
  Presentation's conversation, whose ID the answer names. They live only in the private
  checkpoint store and in the line typed into the user's own Panel. Each attempt writes one
  diagnostic line, `component=agent-resume outcome=sent|skipped:<reason>|kept:<reason>`, with no
  id.

## Evidence

Deterministic tests cover the checkpoint rows (every fault, the omitted list, carry-over, take, live
override, the directory-row requirement, first-Presentation dedupe and recording off), each
provider's id grammar (its accepted forms and alternates, a leading `-`, whitespace, a wrong prefix,
wrong case where it matters, overlong ids and an embedded `'`), that every provider id is a native
and, of an Agent with a hook adapter, a hook-contract provider id, that every typed form is an
interactive start of its provider, and the capture decision table (run token match, mismatch and
tokenless; open, completed and unmarked command evidence; same provider, other provider, `None`,
`Unknown` and `Unsupported` identities; ambiguity and invalid ids), the process source decision
table (the published run's own entry without a hook session; a hook session over an entry naming
another; hook ambiguity and a sole invalid key staying none; candidates refuted by provider or by an
ended command leaving the entry; an entry of a reused pid or another process, no published run, and
`Unknown`, other-provider, `None` and `Unsupported` identities giving none), the command-line source
decision table (an id alone; a hand-typed resume; Claude Code's own command line without an entry;
its run table entry over its command line; a hook session over both; two bound ids, one id bound
twice, a continue flag, another provider's id format, the command line of a reused pid's process, no
sampled command line, another provider's identity and `Unknown` giving none; the catalog's
first-command arguments under the run's start marker naming the id for each of the five launch-time
providers), the command-line binding table (every typed resume reading back its own id for every
provider, every binding option in each written form, and look-alike options, glued short options,
foreign ids, repeated bindings, options after `--`, dash-led values and voiding flags giving none,
with Codex's subcommand and Letta's default key forms), the identity matrix and argument reader for
each launch-time session option, Claude Code's run table reader (the exact pid and creation time
admitted, and outside Windows a `startedAt` at or after it, while an earlier, missing or textual
`startedAt` gives none; a reused pid's later or earlier creation time, no entry, an entry filed
under another pid and a missing directory giving none; an empty, truncated, BOM-prefixed, non-JSON
or array entry, a numeric, zero-padded, signed or .NET-ticks `procStart`, a textual pid, a missing
field, an invalid, option-like, repeated or non-string `sessionId`, trailing text, an entry past 64
KiB and a directory in its place each giving none; a conversation without a transcript giving none,
and a directory past the folder name bound found by its cut), Antigravity's on Windows (the lock its
process holds locked, admitted at that process's exact creation time, while another creation time
and a released lock give none), the carried options (what each provider's grammar keeps and drops,
secrets included), the configuration directory (told by Claude Code's entry and by Codex's lock,
also where two accounts share their conversations, kept whoever names the session, and given by this
platform's own shells to the line's program alone), the folder a terminal opens in again beside its
Agent's own, which run a typed line started (by its tokens, or by its open command where they cannot
be read; another provider, a manual start, a later line and an unmarked shell not), which session
comes back of Pis that wrote a title over their command line (two in one directory each in their
own; the next one in a terminal never in that of the last; a replaced Server's reference with its
Agent, and gone with it; a stored one never the one a neighbour may have written; what each told its
terminal last, through a launcher of its name too, and nothing where it told that), which session
each Agent's own report names in its own form, which run a message was sent to (by the nearest press
alone, by what is left once others have theirs, by a start with a prompt, a copy, a session taken
over, and nothing where two fit), the messages and sessions in the databases of OpenCode's
relatives, Mastracode, MiniMax Code, MothX, Devin and Hermes and in Codex's records, which Cline is
in which session of its background process, which Doubao is in which conversation of their log,
which interface of Codex shows which thread, and the delivery readiness table (a program that stays
beside the shell, another launch kind, no launch kind, every read that cannot decide, each marked
shell at its prompt, managed zsh, bash and fish included, silence and no frame for each, another
directory and an unknown one, and each platform's directory equality, with a link, its target and a
sibling on POSIX), the zsh, bash and fish line (the run prefix, then words that POSIX quoting reads
back as each provider's program and exact resume arguments), the change of directory before it (run
by this platform's own shells, in directories with awkward names and one that is gone), the Clients'
notice selection (once per fact, only while fresh), and the Retry handover (a reference handed over
while the driver runs is taken before it ends, one handed over after it ended starts a new run, a
second one takes the place of the first, and a stopping Server refuses it and leaves it pending).
Candidate joining, lock order, the gate, ordering, spacing, the observer lane, saver wiring, the
process source reads outside the locks, the run tables of Grok, Qwen Code, Copilot, Cline, Kimi and
Oh My Pi, and Antigravity's outside Windows, the session store readers of Oh My Pi, Droid, Qoder
CLI, Kimi, Antigravity and OpenCode 2.x, the refusal retry and the give-up's commit are not claimed
by unit tests.

`apps/orchbee/tests/cli_windows_agent_resume.rs` witnesses them across real stops and restarts in
one Session through the process sources, since Windows withdrew the
[Agent observation channel](../../../crates/agent-integration-writer/README.md#windows-observation-channel-withdrawn)
and no hook reports there. It has one Panel per row: Claude Code named by its run table, and three
rows named only by their command lines, a Grok started with `--session-id <id>` as an Agent start
types it, a hand-typed `codex --search resume <id>`, whose resume carries `--search`, and a
hand-typed `mimo --session <id>`. Each
row's stub is a Node script at a path process identity recognises as that provider, and reports
nothing. The witness writes, from outside the Panel, a Claude Code 2.1.322 run table entry and its
transcript for each Claude Code run, carrying the run's creation time as `Get-Process` reads it. Per row, the witness
proves:

- capture of the fresh session without ambiguity, the Claude Code row's from its run table entry
  alone and the Grok, Codex and MiMo Code rows' from their command lines alone;
- after a restart, the exact cmd line on screen and the exact recorded argument tokens, Claude
  Code's `--resume=<id>` and Codex's carried `--search` included, in the retained directory;
- exactly one delivery per Panel per Server lifetime, across two restarts;
- capture after a resume, the Claude Code row's from its run table entry again and the others' from
  the line that resumed them, which then survives the second restart;
- an Agent that exits leaves no reference in the next checkpoint;
- with the setting off at startup, nothing is typed and the next capture writes no row.

It also keeps the earlier cases: a missing directory restores a plain shell in home, Client input
during the settle refutes the delivery, every run is a stub under the fixture root, and no session
id appears in any file the runtime writes other than checkpoint frames.

Waits read the Agent list as a Client showing it does. The witness runs only on request, under the
system ConHost, which carries cmd's prompt marks, or under the product's ConPTY when
`ORCHBEE_TEST_CONPTY_DIR` names a verified bundle. Its shell is cmd: a restored terminal's `PATH`
comes from the registry, where the user's real provider may sit, and only cmd resolves a command
from its current directory first, where every provider's stub sits.

Every delivery it sees passes the Host's prompt gate at cmd's marked prompt.

Manual runs on Windows stopped and started a Session around each real Agent the run table and
session store cover, Cline, Kilo, MiniMax Code and OpenCode 1.x excepted, as they were not
installed: each conversation reopened in its Panel through managed PowerShell, Claude Code's and
Codex's with their carried `--model`. They ran Claude Code 2.1.331, Copilot 1.0.115, Qoder CLI
1.1.97, Kimi 2.7.3, OpenCode 2.2.5 and the versions of Grok, Qwen Code, Pi, Oh My Pi, Droid, Gemini,
Antigravity and Codex installed then.

It does not prove:

- the managed PowerShell line, which has no end-to-end witness that keeps a real provider out of
  reach;
- anything on macOS or Linux, which have no automated end-to-end witness: the zsh, bash and fish line,
  the POSIX directory rule, capture there and the stop and start paths rest on the decision tables
  and, on macOS, on manual runs with stub providers in a scratch home;
- a refused send's retry, a give-up or its notice, which no CLI read can provoke or observe; they
  rest on the decision tables and the end batch's real-window checks;
- the capture rule's hook candidates and every row only a hook names, Letta's forms, Kilo's and
  the OpenCode TUI's child sessions and a hook session over a run table entry included: no
  end-to-end witness drives a hook since Windows withdrew the channel, so they rest on the
  decision tables;
- any real provider: that its hook key is the id it resumes, that it parses the typed form, or
  where it looks up a session. Same-id and directory evidence rests on the table's sources, and
  where that is documentation only (Cursor, Droid, Devin, Copilot, Antigravity and MiMo Code's help
  text) a resume may fail until a real run confirms the id;
- that a real Grok, Gemini, Qwen Code, Copilot or Pi accepts `--session-id <uuid>` and opens a new
  conversation under it that its resume form reopens, or that any real provider keeps the bound id
  on its command line: the forms follow each provider's documentation or source, unrun here;
- a real Claude Code's run table beyond the native build: whether a build launched through npm and
  Node writes `procStart` as the sampled creation time, and whether it rewrites `sessionId` on
  `/clear` or `/resume`. The format and the native build's equality with the Host's sample were
  read from one 2.1.322 run, and a 2.1.331 run resumed;
- any run table or session store on macOS or Linux, any Agent version other than those run, or Cline,
  Kilo, MiniMax Code and OpenCode 1.x at all, whose stores were read from the sources of 3.0.77,
  7.11.3, 0.9.4 and 1.19.6: store layouts change between versions, and a changed layout gives no
  entry. That Claude Code's POSIX build keeps `startedAt` after its process starts, and that each
  `agy` holds exactly one conversation lock open, were read from one macOS machine each, unresumed;
- that a real OpenCode 2.x loads both plugins without a plugin error, or that its TUI context
  behaves as the 2.2.5 TUI plugin API types it: the adapter follows those sources, and a real
  2.2.5 run is still pending;
- native provider images, which identity classifies by pure rule in its matrix;
- the Server's diagnostic lines, which go to standard error rather than to a file the witness can
  read.
