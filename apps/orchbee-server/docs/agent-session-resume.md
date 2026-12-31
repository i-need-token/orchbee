# Agent session resume

Status: implemented for managed Sessions on Windows, macOS and Linux: the
`terminal.restore_after_restart` setting, the retained format, capture, delivery after a restart at a prompt the Host confirms, the
one-shot notice when a resume is given up, carry-forward of a delivered reference, the run's own
[carried options](#carried-options), and four [process sources](#process-source) that need no
hook: an Agent's own run table, the conversation id bound on the Agent process's own command line,
the conversation the line the Server started the Agent with opened, and the one session an Agent's
store holds for the run's directory.

Since the user-facing Agent integration was removed, a hook candidate comes only from an
integration a user enabled in an earlier version, and never on Windows, which withdrew the
[Agent observation channel](../../../crates/agent-integration-writer/README.md#windows-observation-channel-withdrawn).
Everyone else resumes only through the process sources: the Agents their [coverage](#coverage)
names, and any Agent started with its conversation id on its command line, such as
`codex resume <id>`. The setting's description speaks only of supported Agents.

## Outcome and scope

A user runs supported Agents in Panels, and the managed Server restarts from its checkpoint. Each
Panel's supported Agent Session should reopen in that Panel once. Every managed Session keeps a
checkpoint and shares this format and these rules; the macOS and Linux line is typed into managed
zsh, bash or fish.

Non-goals: replaying a command, relaunching an arbitrary program, restoring managed Agent names,
and restoring a terminal screen or history. A resumed Agent appears without its former name.

Agent-reported resume commands are never accepted: persisting command text from a report would let
any process in a Panel schedule execution at the next restart.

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
candidates. MiMo Code and MiniMax Code alone have no hook adapter, and the same test asserts that,
so only their own processes name their sessions: MiMo Code's by its
[command line](#command-line), MiniMax Code's by its [session store](#session-store) too.

### Rows

U is a hyphenated UUID: 8-4-4-4-12 hex digits in either case, 36 characters. Evidence: S is source,
D is documentation, H is Herdr precedent. "Directory" says whether resuming outside the session's
own directory changes the outcome; the retained-directory gate applies to every row regardless.
"Re-reports" says when a resumed run reports its session again; until then
[carry-forward](#carry-forward) keeps the delivered reference.

| Provider id      | Program        | Typed arguments (cmd)                                                       | Valid id, max length                                             | Directory          | Wrong or stale id                           | Re-reports                   | Evidence      |
| ---------------- | -------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------ | ------------------------------------------- | ---------------------------- | ------------- |
| `claude-code`    | `claude`       | `--resume=<id>`                                                             | U, 36                                                            | yes                | error, exits                                | yes                          | S, witness    |
| `codex`          | `codex`        | `resume <id>`                                                               | U, 36                                                            | gate               | error, exits                                | yes                          | S, witness    |
| `grok`           | `grok`         | `--resume=<id>`                                                             | U, 36                                                            | no                 | error; UUIDs never match titles             | yes                          | S             |
| `opencode`       | `opencode`     | `--session=<id>`                                                            | `^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$`, 30                          | 1.1.25 yes; 2.x no | 1.x exits 1; 2.x empty session with that id | 1.x on first prompt; 2.x yes | S             |
| `kilo`           | `kilo`         | `--session=<id>`                                                            | as OpenCode, 30                                                  | no                 | error, exits                                | on first prompt              | S             |
| `mimo`           | `mimo`         | `--session=<id>`                                                            | as OpenCode, 30                                                  | as OpenCode 1.x    | as OpenCode 1.x                             | never: no hook               | D (help)      |
| `cursor`         | `cursor-agent` | `--resume=<id>`                                                             | U, 36                                                            | probably           | error or new chat                           | probably no                  | D, H          |
| `qodercli`       | `qodercli`     | `--resume=<id>`                                                             | U, 36                                                            | yes                | error or new session                        | yes                          | D, bundle     |
| `antigravity`    | `agy`          | `--conversation <id>`                                                       | U, 36                                                            | undocumented       | error or new conversation                   | on first prompt              | D             |
| `droid`          | `droid`        | `--resume=<id>`                                                             | U, 36                                                            | probably           | error or new session                        | yes                          | D, H          |
| `kimi`           | `kimi`         | `--session=<id>`                                                            | `session_` and a version 4 U, 44                                 | strict spelling    | error, exits                                | yes                          | S             |
| `letta`          | `letta`        | `--conversation <id>`; `default:<a>` → `--conversation default --agent <a>` | `^(?:local-)?conv-U$`, `^default:agent-(?:local-)?U$`, 56        | no                 | error or new conversation                   | yes                          | S             |
| `devin`          | `devin`        | `--resume <id>`                                                             | `^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){0,7}$`, 64 (provisional)         | yes (else prompts) | error or new session                        | unknown                      | D, H          |
| `hermes`         | `hermes`       | `--resume <id>`                                                             | `^[0-9]{8}_[0-9]{6}_[0-9a-f]{6,12}$`, `^local-[0-9a-f]{64}$`, 70 | no                 | error, exits                                | yes                          | S             |
| `pi`             | `pi`           | `--session <id>`                                                            | U, 36                                                            | yes (else forks)   | error, exits                                | yes                          | S             |
| `omp`            | `omp`          | `--resume <id>`                                                             | U, 36                                                            | no                 | error, exits                                | yes                          | S             |
| `gemini`         | `gemini`       | `--resume=<id>`                                                             | U, 36                                                            | yes                | error, exits                                | yes                          | S             |
| `github-copilot` | `copilot`      | `--resume=<id>`                                                             | U, 36                                                            | no                 | new empty session with that id              | unknown                      | D             |
| `qwen-code`      | `qwen`         | `--resume=<id>`                                                             | U, 36 (arena `-agent-…` ids fail closed)                         | yes                | "No saved session found", exits 1           | yes                          | S             |
| `cline`          | `cline`        | `--id <id>`                                                                 | `^[0-9]{13}_[0-9a-z]{5}$`, 19                                    | no                 | empty session with that id, or error        | on first run                 | S             |
| `minimax-code`   | `mcode`        | `--session=<id>`                                                            | `^mvs_[0-9a-f]{32}$`, 36                                         | unknown            | error, opens none                           | never: no hook               | S (fragments) |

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

MiMo Code is a shell around OpenCode 1.x and follows its row: its 0.1.16 help documents
`-s`/`--session <id>` to continue a session, `-c`/`--continue` and `--fork`, and its ids take
OpenCode's `ses_` form. Its process grammar is OpenCode's plus MiMo's own options
([unlisted options](#command-line)). It has no hook adapter, and none of OpenCode's plugin reporting extends to
it, since its plugin directory is unverified. Only a run whose command line binds an id, such as a
hand-typed `mimo --session <id>` or a delivered resume, is ever captured; a bare `mimo`, which
documents no launch-time id, names no session and is not resumed. Its directory and wrong-id
behavior are assumed to be OpenCode 1.x's, unverified by a real run.

MiniMax Code's facts come from its public source, `MiniMax-AI/minimax-code`, read in fragments
through code search and never run here. `packages/tui/src/cli/contract.ts` declares
`--session [id]`, whose value is optional, so the id is typed after `=`; a bare `--session` opens a
picker. `createRuntimeSessionId` in the session system's `record-service.ts` makes the ids. The TUI
reports an id it does not find among its sessions (`session-flow.ts`), and its launcher catches an
open that fails (`launcher.ts`); neither sends a prompt. No option found there gives a new session a
chosen id, so the run of a new conversation is named by its [session store](#session-store) alone. A
resumed run keeps the id it was resumed with, by its command line where that can be read and by the
[opened line](#opened-line) elsewhere.

Not in the table:

- **Mastracode.** Below 0.45.0, `mastracode resume <id>` runs a headless model turn whose prompt is
  `resume`, with every tool auto-approved; from 0.45.0 the same words open its interface. Neither
  its hook payload nor its hook environment proves which version runs, a package-version check
  races upgrades and `PATH` order, and no argument form resumes on 0.45.0 or later while failing
  harmlessly earlier. A typed resume could therefore send a prompt, which rule 2 forbids.
- **Amp, Kiro, Maki, Muse, AtomCode, CodeBuddy Code, Command Code, DevEco Code, Doubao CLI,
  Reasonix, Snow CLI, MothX, J-Code, OpenClaw and Prime Agent** have no hook adapter and no admitted
  resume form, so no session of theirs is ever captured.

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
- Resume tokens use only `[A-Za-z0-9_=-]`: never `'`, `:` or `.`. Letta's stored `default:<agent>`
  key is split into `--conversation default --agent <agent>` before it is typed.
  [Carried options](#carried-options) follow them and may add `:`, `/`, `\`, `.` and `+`; no token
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
  Client input, and the run table entries and session store files of the
  [covered](#coverage) Agents, which any process of the user can write (bounded, strictly parsed,
  and admitted only for the exact processes or the run's own directory they name).
- Trusted after admission: canonical Agent sessions, Workbench membership, and command and process
  evidence the Worker reports for one exact Terminal generation. That includes the command line of
  the published run's own process in the Host's sample, read only through the closed
  [binding table](#command-line); the Panel's reports and any reported command text never are.
- Absence: a Presentation without a reference restores a plain shell.

## Data

- `AgentResumeProvider` is the closed provider table. `RetainedAgentSession` pairs a provider with
  its native session id, which must be valid in that provider's own grammar (the
  [table](#rows)) and is kept verbatim, never case-folded. Every grammar admits only ASCII letters,
  digits, `_` and `-`, plus the `:` of Letta's stored key, which is never typed, and no id begins
  with `-`, so an id carries no option or command injection. The id is checked at capture and
  again at parse. It also keeps the run's [carried options](#carried-options), checked the same way.
- The checkpoint `agentSessions` list holds one `presentationId`, `provider` and `sessionId` row per
  Presentation, with the carried options as `arguments` when there are any. The [checkpoint contract](workbench-checkpoint.md#per-presentation-agent-session-references)
  owns its validation, carry-over and order.
- `WorkbenchAuthority` keeps restored rows as pending restart intent keyed by Presentation.
  `pending_agent_session` reads an entry, `take_pending_agent_session` consumes it and
  `return_pending_agent_session` puts back one a refused send took; none changes the Workbench
  revision. `give_up_agent_resume` consumes an entry and publishes the
  [notice fact](#what-clients-show), one revision.
- The Session coordinator owns carried references: each delivered reference, with the exact
  Terminal generation its delivery reached, the tokens it typed and, once bound, its run anchor.
  They live only in memory, for one Server lifetime.
- It also owns [opened conversations](#opened-line): at most one per terminal, with the line that
  opens it and, once bound, the process it is held for. A successor gets that process and a digest
  of the conversation through the [binding record](workbench-checkpoint.md#binding-record).
- It also keeps, in memory alone, the conversation each run was last known in and when a run of each
  Agent last left a folder, for the [session store](#session-store) source.
- A `ProcessSourceEntry` is the session one exact run, its pid and creation time, holds as its
  Agent's run table or session store names it, with the source that named it. It is read just
  before one capture and lives only for that capture.
- Each committed process sample keeps the published run's arguments after its program, read from
  that run's own row, for as long as the run stays published, and the run's own process with its
  descendants, at most 32, and its directory, which the run table and session store reads look up.
  They live only in memory and are never written; a conversation id bound in the arguments is the
  [command-line](#command-line) source.

## Capture rule

Each checkpoint capture computes at most one live reference per bound Presentation. A carried
reference decides first ([carry-forward](#carry-forward)); without one, or once it drops, these
steps decide.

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

   | Identity                  | Effect                                                           |
   | ------------------------- | ---------------------------------------------------------------- |
   | `Agent { provider: p }`   | Keep candidates of provider `p` only.                            |
   | `None`                    | Drop all: the provider exited without a session-end observation. |
   | `Unknown` / `Unsupported` | No effect.                                                       |

4. **Result.** Exactly one distinct `(provider, native key)` gives a reference, and only if the key
   is a valid id. Two or more give none.
5. **Process source.** When no candidate remains, whether none was supplied or steps 2 and 3
   refuted all, the generation's published run decides through its own process while the
   generation's identity is `Agent` of that run's provider, or `Unknown` with
   `command-line-unreadable`: the run table entry read for that exact run, else the one conversation
   id bound on that run's own command line, else, for a run whose command line was never read, the
   conversation the Server's own line opened for it, else the sole session its Agent's store holds
   for the run's directory since the run started, gives the reference ([process source](#process-source)). Otherwise none.
6. **Excluded sources.** Explicit Panel Agent reports, other report sources, process names alone,
   screen and scrollback content, a directory's most recent session among several and any reported
   command text never grant a reference.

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

A Server that takes a Session over resumes nothing in the terminals it adopts, so the reference the
checkpoint left for one is pending only until the terminal's samples settle: until a run is
published there, none runs there, or the process the replaced Server recognised as the Agent is
gone. From then on the rule above decides alone, for every provider, and no later capture carries a
conversation whose Agent left. Where the published run is that very process, its reference stays
known for it: the [session store](#session-store) may name it again, and for a provider without a
process source, whose hook tells a new Server nothing before its next report, it stays the run's
reference until a hook session does or the run ends. A resume that the replaced Server had not typed
yet is dropped the same way.

Capture uses the existing triggers: the background saver after a layout change or every 30 seconds,
and the fresh final capture at clean stop. An Agent started less than 30 seconds before a crash may
be missed.

### Process source

When no hook candidate remains, the generation's published run names its session through its own
process, in this order:

1. its Agent's [run table](#run-table) entry;
2. the conversation id bound on its own [command line](#command-line), for every provider in the
   table;
3. where that command line was never read, the conversation the [line](#opened-line) the Server
   started the run with opened;
4. the sole session its Agent's [session store](#session-store) holds for the run's directory.

The run table wins because it follows the conversation the process holds now, while the command
line names the one the process started in. The session store matches by directory and time rather
than by process, so it is the weakest and decides only when no other names a session. Each admits
only the published run, its pid and creation time, while the generation's identity is `Agent` of
that run's provider, or `Unknown` only because a command line cannot be read: the run was published
as its provider's, and only the command line needs the arguments. The order is decided in one
place, `select` in the Session coordinator's `agent_resume` module.

Pi, Kimi Code and MiniMax Code set their process title. On macOS and Linux a title overwrites the
arguments, so the command line of such a run reads as that one word: its identity stays `Unknown`
with `command-line-unreadable`, and nothing tells its options or its mode. On Windows the command
line stays readable.

#### Coverage

| Source        | Provider ids                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run table     | `claude-code`, `grok`, `qwen-code`, `github-copilot`, `cline`, `kimi`, `antigravity`; `codex` without its background server; on macOS and Linux `omp` |
| Session store | `codex`, `pi`, `omp`, `droid`, `qodercli`, `kimi`, `gemini`, `antigravity`, `opencode`, `kilo`, `cline`, `minimax-code`                               |
| Command line  | every provider in the [table](#rows)                                                                                                                  |
| Opened line   | every provider in the [table](#rows), for a run whose command line cannot be read                                                                     |

MiMo Code keeps a session's directory only in SQLite, which the Server does not read for it: it was
never run here, so nothing shows which of its table's rows a person holds. OpenCode 1.x, Kilo and
MiniMax Code were, so their tables are read.
Hermes 0.23 records a CLI run under an id that its own session list never holds and keeps the
conversation under another id in SQLite, so its run entry would resume nothing. Letta, Devin and
Cursor have no file source here. These resume only through the command line or a hook session.

The run table and session store paths are the ones the Server's home gives: process samples carry no
environment, so an Agent pointed at another directory for itself alone is not seen. Claude Code is
the exception: a person often keeps another account's directory beside `~/.claude` and gives a run
`CLAUDE_CONFIG_DIR` for it, so its entry is looked for in the directory the Server's own
`CLAUDE_CONFIG_DIR` names, in `~/.claude` and in each `~/.claude-*` folder, and its transcript in
the directory that holds the entry. The Server never reads another process's environment. Before
each capture the Server lists, under the coordinator lock, the published runs whose identity the
process source admits and whose provider is covered, each with its processes and directory from the
latest sample and whether another published run of that provider, of any identity, shares the
directory, then reads their files with no lock held. Every read is bounded: at most 4,096 entries
per listing or open files per process, a whole JSON file within 1 MiB, a header line within 256 KiB
and an SQLite table within 64 MiB of pages, those its long rows go on in included, and anything
missing, unreadable, oversized, malformed or ambiguous is no entry, never an error. The capture
admits an entry only while the generation still publishes that exact run, so a run that changed in
between gains nothing. Restore never reads these files, and the entries are kept only for that
capture.

#### Run table

Some Agents keep a record per running process naming the conversation it holds. A record counts
only for the published run's own process or one it started, since some Agents record a child, at
most 32 from the latest sample: its process id is one of theirs, and the start it records, or the
time it was written, is that process's creation time or later, so a record a dead process left
behind never names a later process that reuses its id.

Antigravity, Codex and Oh My Pi keep no such record. Each `agy` holds its conversation's empty lock
file open for as long as it runs that conversation, but for one that opened what another `agy` had
open: it gets no lock and so no entry, also once the other has left, and a restart resumes the
conversation only in the terminal that had it first. Oh My Pi 19.6.1 holds the transcript of the
session it writes open from that session's first write until it leaves the session, its subagents'
transcripts a level deeper. Codex 0.178.0 holds a lock file of its own for each thread it has open,
but usually in the one server it keeps in the background for every run of the account: only a run
without that server, such as one started with `--no-daemon`, holds its threads' locks itself.

On macOS and Linux the Server reads the open files of those same processes through `open_files_in`
and `open_files_beneath` in `orchbee-local-runtime`, each only while its process id still names the
process the Host sampled, compared before and after the read, so a later process that reuses the id
gives nothing. Windows names the processes that hold a file open, not the files a process holds
open, so there the Server asks who holds each lock through `file_holders`, among the locks another
handle holds locked now, of the 256 made last and at most 32, each holder compared by process id and
creation time. An answer costs Windows tens of milliseconds of processor time, so it stands until
the lock is released or its holder ends or takes another lock. Oh My Pi writes no lock, so on
Windows it keeps only its [session store](#session-store) entries.

| Provider id      | Record                                           | Admitted                                                                                                      |
| ---------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `claude-code`    | `<directory>/sessions/<pid>.json`                | `procStart` equal to the sampled creation time on Windows, else `startedAt` at or after it; with a transcript |
| `grok`           | `~/.grok/active_sessions.json`                   | the process's newest entry, opened at or after its creation                                                   |
| `qwen-code`      | `~/.qwen/sessions/<pid>.json`                    | an interactive (`tui`) entry started at or after the process's creation; one session only                     |
| `github-copilot` | `~/.copilot/session-state/<id>/inuse.<pid>.lock` | a lock holding the pid, created at or after the process, beside `events.jsonl`; one only                      |
| `cline`          | `~/.cline/data/sessions/<id>/<id>.json`          | the newest session the process started, named for a time since the run started                                |
| `kimi`           | `~/.kimi-code/sessions/<folder>/<id>/presence/`  | the one session holding a `<pid>-<uuid>.json` marker of version 1 whose `startedAt` is at or after creation   |
| `antigravity`    | `~/.gemini/antigravity-cli/presence/<id>.lock`   | the one conversation lock the process holds open                                                              |
| `codex`          | `~/.codex/thread-writer-locks/<id>.lock`         | of the user threads whose lock the process holds open and that have a record, the one opened or written last  |
| `omp`            | `~/.omp/agent/sessions/<folder>/<file>.jsonl`    | the one transcript the process holds open, named by its `session` line, on macOS and Linux                    |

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

#### Session store

Agents without a run table file each session in a store. The run's session is the one session the
store holds for the run's directory written since the run started, with one second of slack for
Agents that write whole seconds. None, or two or more, give nothing, and so does a directory that
another published run of the same provider shares, since its sessions could be either run's. Once
that run left, seen gone by a sample or closed with its terminal, what it wrote still looks like the
other's, so from then on a session counts only when it was written since. The same holds for a run a
takeover found, which may have had such a neighbour before the Server watched. One written earlier
counts only where the run was known in it, by an earlier capture or by the reference the checkpoint
left for that process. So the one that stays is resumed only once it wrote again. Two stores differ:

- Codex shows which threads are open. Its background server closes the thread of a run that left a
  minute later, so a thread counts whose lock was made after that run left, or still stands once
  that minute is over, however long ago it was written; one without a lock counts only when it was
  written after that minute, or, where Codex keeps no locks, since that run left.
- OpenCode 2.x keeps one file for all its runs, which tells no writer, so nothing of it is withheld:
  one that has no conversation yet may be given the tab another one left in the folder.

A run that no sample published, as one that ended within a second, is not seen as a neighbour. Only
folders and files written since the run started are read, so a session reopened inside the Agent
from an older folder is not seen. Codex is the exception: its locks name the threads open now and
since when, so a thread opened since the run started counts wherever its record lies, found by the
day its id begins with, and once one of the directory's threads is open, those that are closed do
not count. Directories compare without a trailing separator and, on Windows, without regard to case
or separator.

| Provider id    | Store                                                            | Session                                                                         |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `codex`        | `~/.codex/sessions/<year>/<month>/<day>/*.jsonl`                 | a user thread's leading `session_meta`: `payload.id` in `payload.cwd`           |
| `pi`           | `~/.pi/agent/sessions/<folder>/*.jsonl`                          | the leading line that carries `id` and `cwd`                                    |
| `omp`          | `~/.omp/agent/sessions/<folder>/*.jsonl`                         | as Pi                                                                           |
| `droid`        | `~/.factory/sessions/<folder>/*.jsonl`                           | as Pi                                                                           |
| `qodercli`     | `~/.qoder/projects/<folder>/*.jsonl`, `~/.qoder-cn/projects/…`   | the first line's `sessionId`, in the first of its `directories`                 |
| `kimi`         | `~/.kimi-code/sessions/<folder>/session_<id>/state.json`         | its `id`, equal to the folder name, in its `cwd`                                |
| `gemini`       | `~/.gemini/tmp/<project>/chats/session-*`                        | a `main` session's `sessionId`, the project being the one `projects.json` names |
| `antigravity`  | `~/.gemini/antigravity-cli/cache/last_conversations.json`        | the directory's conversation, while its `presence/<id>.lock` is that recent     |
| `opencode` 2.x | `~/.local/state/opencode/latest/tui/tabs.json`, when that recent | the `sessionID` of the directory's only tab                                     |
| `opencode` 1.x | `~/.local/share/opencode/opencode.db`, without that `tabs.json`  | the `id` of a row of `session`, in its `directory`                              |
| `kilo`         | `~/.local/share/kilo/kilo.db`                                    | as OpenCode 1.x                                                                 |
| `cline`        | `~/.cline/data/sessions/<id>/<id>.json`                          | `session_id`, its `cwd` being the directory, its `pid` the hub's                |
| `minimax-code` | `~/.minimax/v2/sqlite/runtime-state.sqlite`                      | the `session_id` of a row of `local_runtime_sessions`, in its `workspace_dir`   |

As Gemini 0.74.1 starts, it adds a summary to the session the folder had before, so that file is as
new as the run's own. A Gemini session therefore counts by the last `lastUpdated` its file's last
64 KiB name, and by the file's time only where they name none.

Cline 3.0.77 leaves a hub behind in the background, and every later run has it hold the session, whose
record then names the hub's process. The run table knows only the run's own, so the store gives such
a session: an interactive one, named for a time since the run started, whose `pid` a file of
`~/.cline/data/locks/hub/` names.

OpenCode 1.x and Kilo keep the sessions of every folder in one table, which is read with what its
write-ahead log holds, without a lock or a write, its columns found by their names. A row counts by
its `time_updated`. One with a `parent_id`, which a subagent has, and one with a `time_archived` are
left out, and a value of another type in a row of the directory gives nothing. No column tells
whether the interface, `opencode run` or `opencode serve` wrote a row, so a session one of those
writes in the directory while the interface has none yet passes for the interface's.

MiniMax Code's `manifest.json` files name no directory, so its table is read instead, with what its
write-ahead log holds, without a lock or a write. MiniMax Code adds columns to that table as it
updates, so they stand in no fixed order and are found by the names in the table's own schema:

- A row counts by its `updated_at_ms`. A conversation a person holds has the `session_kind`
  `conversation`, the `visibility` `visible`, no `parent_session_id` and is not `archived`. A row
  with a parent, which a subagent or a side question has, an archived one, and one of the kinds
  `task`, `peek`, `channel` and `cron` is left out.
- Nothing is given when a row written since the run started has another `columnar_version` than 3 or
  a value of another type; when one in the run's directory is of another kind, hidden without a
  parent, or has an id outside the [grammar](#rows); or when a column is missing or the table is past
  the bound.
- No column found tells which program wrote a row, and MiniMax Code's desktop application, its ACP
  server and `mcode exec` can keep theirs in the same table. Each of these programs keeps a lease
  while it runs, `~/.minimax/v2/runtime-owner-leases/<instance>.owner`, whose first line is its
  process id, and renews the time of the `.lock` beside it (`packages/tui/src/runtime/owner-guard.ts`,
  `runtime-owner/identity.ts`). A lock that grew older than ten seconds is late, which proves nothing
  while the process still runs, so a program has ended only once its lease or its process is gone; a
  later process that took the id of one that crashed counts as that program. The Server looks for the
  leases before each capture. While a program runs whose process is none of the terminals' own, the
  table gives a run only the conversation it was already known in, and once it is gone only what was
  written since, as beside a neighbour. A run whose own lease is not found there is given only the
  conversation it was known in too, since this build then does not see who else runs. A program that
  ended before the first capture after the run started, or that started and ended between two
  captures, is not seen: its conversation in the run's
  directory is taken for the run's while the run has written none.

#### Command line

The Host's process sample carries each process's command line. At each committed sample the Session
coordinator keeps the published run's arguments after its program, read from the row with that
run's pid and creation time, and only when process identity finds that row interactive for the
run's provider: `interactive_agent_arguments` in `orchbee-agent-observation-protocol` gives exactly
the arguments the provider's mode grammar classified, so no runtime, launcher or wrapper token is
ever read. A capture admits a conversation id from them only when all of these hold:

- the arguments come from the generation's published run, as above;
- the option or subcommand that binds the id is in the provider's row below;
- exactly one id is bound;
- the id is valid in the provider's grammar.

| Provider id                | Binds the id                                     | Binds nothing                                                         |
| -------------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| `claude-code`              | `--resume`, `-r`, `--session-id`                 | `-c`, `--continue`, `--fork-session`                                  |
| `codex`                    | the positional after a first positional `resume` | `--last`, `--all`, `--include-non-interactive`, `--worktree`, `--env` |
| `grok`                     | `--resume`, `-r`, `--session-id`, `-s`           | `-c`, `--continue`, `--fork-session`                                  |
| `opencode`, `kilo`, `mimo` | `--session`, `-s`                                | `-c`, `--continue`                                                    |
| `cursor`, `droid`          | `--resume`                                       |                                                                       |
| `qodercli`                 | `--resume`, `-r`                                 | `-c`, `--continue`                                                    |
| `antigravity`              | `--conversation`                                 | `-c`, `--continue`                                                    |
| `kimi`                     | `--session`, `-S`                                |                                                                       |
| `letta`                    | `--conversation`, `--conv`, `-C`                 |                                                                       |
| `devin`, `hermes`          | `--resume`, `-r`                                 |                                                                       |
| `pi`                       | `--session`, `--session-id`                      | `-c`, `--continue`, `-r`, `--resume`                                  |
| `omp`                      | `--resume`                                       | `-c`, `--continue`                                                    |
| `gemini`                   | `--resume`, `-r`, `--session-id`                 |                                                                       |
| `github-copilot`           | `--resume`, `-r`, `--session-id`                 | `--continue`                                                          |
| `qwen-code`                | `--resume`, `-r`, `--session-id`                 | `-c`, `--continue`                                                    |
| `cline`                    | `--id`                                           |                                                                       |
| `minimax-code`             | `--session`                                      | `-c`, `--continue`                                                    |

"Binds nothing" lists options that continue the latest conversation, fork a new one, open a picker
or start a conversation in a place of its own; any of them gives none, since the process may hold
another conversation than any bound id.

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
  so those runs carry an id from their first sample. An Agent that starts as a new Tab's or split's
  first command gets the same id from the Server, which composes the arguments from the shared
  startable Agent catalog; its process tree and command line are a typed start's, so every source
  reads it the same way. Claude Code starts without one, because its run table follows the
  conversation it holds.
- **Optional values.** An option whose value is optional and written with a space, such as
  `grok --resume <id>`, leaves the id where the provider's mode grammar reads a positional
  argument. Grok, Qoder, Kimi, Droid, Copilot and MiniMax Code classify that as unclassified, so
  identity stays `Unknown` and nothing is read. The `=` form, which delivery types, is read.
- **Unlisted options.** An option outside the provider's mode grammar leaves the run unclassified,
  so nothing is read. OpenCode's grammar, which Kilo shares and MiMo Code extends, lists no
  `--fork`, so `--session <id> --fork`, which opens a new fork, gives none. MiMo's grammar adds its
  own flags (`--yolo`, `--dangerously-skip-permissions`, `--never-ask`, `--trust`, `--pure`,
  `--mdns`, `--no-auth`) and value-taking options (`--port`, `--hostname`, `--mdns-domain`), so
  `mimo --yolo -s <id>` is read; its array option `--cors`, which consumes every following word,
  stays unlisted, so a run carrying it gives none.
- **Stale ids.** The command line names the conversation the process started in. When the person
  switches conversation inside the Agent (`/resume`, `/new`, `/clear` and the like) and no hook
  session reports the switch, the next restart reopens the conversation the process started in,
  which still exists: stale, never a prompt. Orchbee does not detect the switch.
- **Platform.** The Hosts report command lines as their system keeps them, and identity splits each
  by the rules of the Host that wrote it, whichever computer reads it.

#### Opened line

The Server composes the line of a start in a new Tab, split or Worktree, of a start a Client asks it
to type into a running terminal, and of a resume it delivers. A line that binds one conversation, by
the rules of the [command line](#command-line), is kept with that conversation for the terminal's
exact Host incarnation, and given to one process:

- **Binding.** The conversation goes to the published run of its provider in a sample whose own
  frame names that line as the shell's latest command, still open. A typed line carries its run
  token. A new shell's first command is the first one the shell marks, taken only while no Client
  input has reached the terminal, since a later mark could be a line the person typed. A run seen
  while another command is the latest one, or after the line ended, drops the conversation. Process
  creation times decide nothing here, because Linux counts them in clock ticks, too coarse to order
  a start and its command.
- **End.** It drops with the first sample that misses that process or publishes another run, a
  hand-off included. An Agent the person starts there afterwards therefore never inherits it.
- **Another Server.** `extensions.conversations` of the
  [binding record](workbench-checkpoint.md#binding-record) names each bound process and the SHA-256
  digest of its conversation. The id stays in the checkpoint, whose reference an adopting Server
  keeps pending; the first sample there that shows that process and a reference with that digest
  takes the reference for the process, and one that misses the process drops both. A reference
  another Agent of the terminal left, which an older checkpoint may still hold, has another digest,
  and the first sample that shows the process drops it.
- **Limits.** [Carried options](#carried-options) come from the command line alone, and of its own
  line the Server keeps the conversation only, so a resumed Pi starts without the `--model` or other
  options it had. A line a Client composes itself, as the TUI and `orchbee agent start` do for a
  terminal that already runs, and one the person types are not known to the Server, and cmd marks no
  command. A new terminal's line is not known either where the person typed there before the Server
  read the shell's first mark. Such a run is left to the run table and the session store, so of
  several Pi started that way in one folder none resumes: nothing tells their sessions apart, and
  none is guessed. As with the command line, a conversation the person switched to inside the Agent
  is not seen.
- **One-shot runs.** Without arguments to read, a `pi -p` looks the same as an interactive Pi. One
  that runs while the last checkpoint is written is captured as such, so after the restart its
  terminal may open its conversation in an interactive Pi. It is that run's own conversation, and
  nothing is sent in it.

### Conversation records

A Client that shows the conversation of a Panel's Agent asks the Server which record that Agent
writes now, on the Panel Agent `conversation` stream that
[`schemas/workbench`](../../../schemas/workbench/README.md) declares. The Server answers from the
same published run and the same run table and session store sources, read again only while such a
stream is open, at most once a second for it, and once more as soon as the run has ended; it never
reads them for this otherwise, and it names files without reading any conversation. Where a source
cannot tell the run from another run of the same Agent in the same directory, it names nothing
rather than guess. The Server admits the files process's follow and reads of exactly that record, or
a file in its folder, for that Client's connection while the stream lasts. Locating a record changes
nothing that capture, retention or delivery reads.

### Carried options

A live reference keeps the published run's own launch options, so a resume reopens the
conversation as the person started it: `claude --model sonnet` resumes as
`claude --resume=<id> --model sonnet`. They come from the arguments the
[command-line](#command-line) source reads, through the provider's mode grammar, whichever source
named the session, and only while the run's provider is the reference's. They are typed after the
resume tokens. A run whose command line cannot be read has none, except those the line that resumed
it already carried.

- **Kept.** The grammar's options with their values, its optional-value options and its flags. An
  alias or function that adds options, such as one expanding `cc` to `claude --model opus`, leaves
  them on the Agent's own command line, so they are kept too. An option repeated with the same value
  is kept once, in its last place, since such an alias adds its own again with every resume.
- **Dropped.** Positional words and everything after `--`; every option that binds or voids a
  conversation, as the command-line table lists, and Letta's `--agent`; the prompt options `-i`,
  `--prompt-interactive` and `--image`; an option missing its value; and any option whose tokens
  break the [token rule](#tokens-and-quoting). A list longer than 32 tokens or 1024 bytes in all is
  dropped whole.
- **Retention.** The checkpoint row keeps them as `arguments`, and a delivered reference carries
  them forward with its tokens, so every later restart types them again.

## Carry-forward

Several providers stay silent after a resume until a prompt or run starts (the table's
"Re-reports" column), so the capture rule alone would find no candidate and the next restart would
lose the session. A delivered reference therefore stays capturable while, and only while, the
process its delivery started lives in that Terminal generation. It applies to every provider: where
the provider re-reports or its run table names the session, that takes over, and the anchor binding
keeps it safe without a per-provider flag.

- **Record.** When the send's admission takes the pending reference under its locks, the Session
  coordinator records it as carried for that exact Terminal generation, with the tokens the
  delivery types and no anchor. The pending reference is consumed as before.
- **Bind.** At each committed process sample of that generation, the first published run decides.
  The reference binds to that run's anchor, its process id and creation time, when the run's
  identity is `Agent` of the carried provider and the anchor row's decoded arguments end with the
  typed tokens. Any other first run drops it, so a manual start of the same provider never
  inherits a failed resume.
- **Capture**, per Presentation:
  1. Any candidate at that generation, or a [run table](#run-table) entry of its published run, drops
     the carried reference for good, and the capture rule decides. That covers a re-report of the
     same key, a new key and ambiguity, and a run that went on to another conversation.
  2. Otherwise, a bound reference whose anchor is still the generation's published run, as `Agent`
     of its provider, is written as the live reference.
  3. Otherwise a bound reference is dropped. An unbound reference is kept for its first run but
     never written, so a resume that fails fast is never typed again.

- **Other drops.** A binding or generation change, or the Presentation going away, drops it. With
  the setting off it is not written. The creation time defeats process id reuse, and a run that
  hands off to a new anchor no longer matches, so its reference drops. A run whose arguments cannot
  be read never binds, so its reference drops too, and the [opened line](#opened-line) keeps the
  conversation for it instead.

One pure decision, `carried_outcome`, gives each moment's `Bind`, `Write`, `Keep` or `Drop`.

Stale ids stay harmless:

- If the Agent exits and a new session starts without a report, the anchor is gone, so the
  reference drops.
- If the conversation switches inside the process with no report and no run table entry (Cursor
  `/new` without `sessionStart`, or an untouched switch in OpenCode 1.x), the next restart reopens
  an older conversation that still exists. That is never a prompt.
- A later report drops the reference at the next capture, at most 30 seconds away. A report that
  appears and ends between two captures can leave the old id, which is stale but harmless.

## Delivery

Orchbee types the provider's own resume command into the restored shell, the way Herdr does, instead
of launching the Agent as the terminal's program: the shell
[the terminal was created with](workbench-checkpoint.md#terminal-programs) where the Host marks its
prompts, else the default one. The shell survives the Agent's
exit, profile `PATH`, `.cmd` or `.ps1` shims and the startup files of zsh, bash or fish resolve as when
the user types the command, and
the run prefix gives the resumed run a token, so the next capture finds it like any other run, or
keeps the delivered reference while the provider stays silent ([carry-forward](#carry-forward)).
Launch programs and the restored-program policy stay unchanged.

The Host's own launch record for the terminal's root, the `launchKind` of its process sample,
chooses the line; the root's command line is never read.

| Launch kind                                                     | Typed line                                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Managed PowerShell: `powershell` or `pwsh` with prompt marks    | `<#orchbee-run:<token>#> & (Get-Command '<program>' -ErrorAction Stop \| Select-Object -First 1) '<arg>' …` |
| Interactive cmd with prompt marks                               | `<program> <arg> …`                                                                                         |
| Managed zsh, bash or fish: the Host's startup with prompt marks | `: orchbee-run:<token>; <program> <arg> …`                                                                  |
| Any other shell, unmanaged PowerShell included                  | Nothing: the reference is given up.                                                                         |
| None: the Host predates the prompt gate                         | Nothing: the reference is given up as `terminal-too-old`.                                                   |

The line is an idle-prompt send, as an Agent start's is: the Host types it only while the root
shell waits at a fresh, empty, marked prompt, and otherwise refuses with `prompt-unconfirmed`,
having typed nothing ([prompt-gated input](../../orchbee/docs/windows-agent-start.md#prompt-gated-input)).
The records are one paste of the line, then Right for PowerShell, then Enter, as an Agent start
types them. The token is 16 bytes of operating-system entropy as 32 lowercase hex digits; without
entropy the reference is skipped. Managed PowerShell, zsh, bash and fish strip the prefix, echo the token
in the command's start and finish markers and keep the line out of history, as for an Agent start
([Agent start](../../orchbee/docs/windows-agent-start.md)). A word the shared quoting
cannot type, which no id grammar admits, skips the reference.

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
still pending reference to the driver under the registry and coordinator locks it committed the
new binding under. The candidate queues behind the running driver, which takes it after its other
candidates, or, when the driver already ended in this Server lifetime, starts a new run. A run
ends in the same critical section that finds no queued candidate, so a handed-over reference is
never left unattempted while the Server runs. Its attempt waits one second from the Retry so the
Client can size the new terminal, then follows the same gate, spacing, readiness, guards and
consumption as a startup candidate. Start in home folder consumes the reference instead. A
stopping Server refuses the handover, and the final capture carries the reference.

### Gate, order and spacing

- **Gate.** The first successful Client viewer attachment of this Server lifetime opens the gate,
  or the first `returning` answer to a Client that shows a conversation in its terminal's place and
  so attaches no viewer; the process observer's own viewers never do. The driver then waits one
  second so Clients can size what they show. With no Client, nothing is typed and the references
  carry over.
- **Order.** Terminals a Client viewed either way go first, then the rest, each group in
  restoration order. Deliveries are at least 250 ms apart.
- **Readiness.** Each candidate's attempt has a 10-second deadline from its start. The driver reads
  the terminal every 250 ms through the process observer's on-demand lane, which keeps every
  temporary viewer serialized with the periodic samples: one fresh frame for the shell's report and
  reported directory, then one process sample, whose root directory stands in when the shell
  reports none. Every wait, a refused send's included, sleeps on the driver's own thread, which
  holds no lock and no shared channel, so neither the Server's dispatch, the Worker channel nor
  anyone's typing waits for it; stop wakes it.
- **Not viewed.** A Panel no Client viewed resumes at its current geometry, 80x24 if no Client sized
  it. The Agent redraws its live region at the next resize; transcript already printed stays
  wrapped.

### Guards

Before every read, under the registry and coordinator locks, the reference must still be pending,
the Presentation must keep the binding it had when the driver took the candidate (at the driver's
start, or at the Retry) and the started Terminal generation of its first attempt, no Client input
may have reached that terminal since then, and its shell must not have echoed any command. Client input is typed bytes, key and text
input and pastes on a controller, and every Client send; focus, mouse reports and resizes are not.
Notes about Client views and input are taken while their paths hold the coordinator lock.

Each read then decides:

| Shell report        | Process sample                                        | Decision                    |
| ------------------- | ----------------------------------------------------- | --------------------------- |
| Running             | Any                                                   | Give up: not idle.          |
| Any                 | No sample                                             | Wait.                       |
| Any                 | Another program beside the shell and its console host | Give up: not idle.          |
| Any                 | Launch kind is another shell                          | Give up: unsupported shell. |
| Any                 | No launch kind                                        | Give up: terminal too old.  |
| Any                 | Row limit reached or an unreadable row                | Wait.                       |
| At prompt or silent | Shell only                                            | Try the gated send.         |
| No frame            | Shell only                                            | Wait.                       |

A shell's report is only a sign that a send is worth trying; the Host's gate decides, typing only
at a fresh, empty prompt it confirmed. A silent shell is tried too: the Client viewing a restored
Panel resizes it within the settle, and the console host's repaint, or zsh's and bash's redraw of
the prompt line, erases the prompt's marks from every later frame while the Host's gate still holds
that prompt. With no Client input or command since the restore and the shell alone in its console,
nothing else can be waiting for input there. A creation's Agent start delivery does not count
silence; a [typed start](agent-start-delivery.md#typed-start), whose terminal already ran and may
have been repainted, tries a silent shell too.

The shell-only rule is the strict idle-shell rule an Agent start uses, shared in
`orchbee-agent-observation-protocol`. The directory, the reported one else the root's, must equal
the retained one by the rule of the platform the terminal runs on: this computer's, or the one a
remote machine's link reported, before which no directory is read there. On Windows the two compare
ASCII case-insensitively with one trailing separator trimmed, except a drive root's. On macOS and
Linux they are equal byte for byte after one trailing `/` is trimmed, except the root's, or, on this
computer only, both are absolute and name the same existing directory by device and inode, as zsh,
bash and fish decide whether `$PWD` still names the current directory; a link, the `/private` spelling
macOS gives `/tmp` and `/var`, and another case on a case-insensitive volume therefore match. Another directory skips: resuming elsewhere fails for
Claude Code, whose session lookup is per project, misplaces Codex, and for other providers changes
the outcome where the [table](#rows) says so. No directory evidence waits.

On a try, the send's own admission checks every guard again under its locks and takes the
pending reference before any record leaves, so an input admitted before that point refutes the
delivery and one admitted after it follows the typed line.

The Host answers the gated send:

| Answer                                 | Then                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Accepted                               | Sent; the reference is carried.                                                                          |
| `prompt-unconfirmed`, `settling`       | The reference goes back to pending; after the Host's 100 ms quiet period the guards and reads run again. |
| `prompt-unconfirmed`, any other state  | The reference goes back to pending; after 250 ms the guards and reads run again.                         |
| The Host lacks the gate                | Given up as `terminal-too-old` at once; never retried and never sent ungated.                            |
| Any other failure, or partial progress | Skipped and consumed.                                                                                    |

A refusal typed nothing, so retrying within the deadline is safe. A deadline that a refusal reached
gives up as `prompt-unconfirmed`; one that no read decided gives up as not ready.

### Consumption

A reference is consumed, without retry in this Server lifetime, by Client input, an observed
command, a changed binding or generation, a Presentation that is gone, a directory mismatch, a
busy terminal, an unsupported or too-old shell, a deadline, unavailable entropy, and every
attempted send except a gate refusal that typed nothing, which puts it back for the next read
within the deadline. It stays pending, for the next checkpoint to carry, when its terminal has no
started physical target or the Server stops first. The driver
stops and joins early in clean stop and startup abort, while the Worker still runs, so the final
capture carries every reference not yet attempted.

### Failures

| Case                                       | Behavior                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| Retained directory missing at restore      | Held with its reference; Retry resumes it, Start in home folder consumes it.      |
| Directory differs when ready               | Skipped and consumed.                                                             |
| Provider not on `PATH`                     | The shell prints its own error and stays; no run binds, so no capture writes it.  |
| Session gone, such as a deleted transcript | The provider errors and exits, or opens an empty or new session; the shell stays. |
| Busy, unknown or touched terminal          | Skipped and consumed.                                                             |
| Prompt never confirmed within the deadline | Given up with a notice; nothing typed.                                            |
| Terminal started by an older Orchbee       | Given up with a notice; nothing typed.                                            |
| No Client before stop                      | Nothing typed; the references carry over.                                         |

### What Clients show

In a Panel that shows its terminal a success shows nothing new: the Panel shows the typed line and
the provider's own output or error. One that shows a conversation the Server locates never shows the
shell: from the restart until the Agent is in its conversation the
[`conversation`](../../../schemas/workbench/README.md) stream answers `returning` with that
conversation's record, which the Client shows with the Agent starting, and the Presentation keeps
the conversation's title. The answer ends early once the driver gives the reference up, the typed
line ends without an Agent or another Agent runs there; with none, it is `left`, and the Client
offers to open the Agent in the conversation again. Sidebar Agent rows appear through ordinary
observation once the Agent starts.

A give-up the person could not tell from the screen publishes a one-shot fact on the Presentation,
`agentNotResumed { at, providerId, reason }` in the
[Workbench snapshot](../../../schemas/workbench/README.md): the give-up's Unix milliseconds, the
provider and the reason. Both Clients show it as a 4-second status notice, the TUI's status line
and the GUI's notice with the same words, an identical notice already showing keeping its time:

| Reason               | Given up for                                                                | Notice                                                                                                   |
| -------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `prompt-unconfirmed` | A gate refusal at the deadline, a busy terminal, another shell, no decision | "{Agent} conversation not resumed: the shell was not at its prompt, so nothing was typed."               |
| `terminal-too-old`   | No launch kind, or a Host without the gate                                  | "{Agent} conversation not resumed: this terminal was started by an older Orchbee, so nothing was typed." |

Client input, an observed command, a changed binding, a gone Presentation, a directory mismatch,
unavailable entropy and a failed send stay quiet: the person caused or sees them, or no notice can
help. The fact is runtime-only, never checkpointed, and leaves only with its binding: a rebind,
the Presentation's removal or a Server restart. No timer clears it, so each published fact advances
the revision exactly once and a refusal or a returned reference never does. A Client shows each fact
once, keyed by Presentation and time, and only within 60 seconds of `at` by its own clock, so a
Client that connects later says nothing.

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
- A live reference comes only from the capture rule, or from a delivered reference bound to the
  live process its delivery started. The capture rule's process source admits only the run table
  entry of the published run's exact process or one it started, the one conversation id bound on
  that run's command line, the conversation opened by the line the shell still ran when that process
  was seen, or the sole session its Agent's store holds for the run's directory since the run
  started and, OpenCode's aside, no other run of that Agent may have written.
- A reference a takeover found in the checkpoint outlives neither the first settled sample of its
  terminal, unless the process it was kept for still runs, nor that process.
- With the setting off, no row is written and nothing is typed.
- Delivery happens only when all of these hold: the setting was on at startup, the binding and
  Terminal generation are unchanged, no Client input reached that terminal, no command was
  observed, the directory equals the retained one, the strict idle-shell rule holds, the shell
  reports its prompt, and the Host confirms the prompt and types the line itself. No resume is
  ever sent ungated.
- A give-up with a notice costs one Workbench revision; a quiet give-up, a refusal, a retry and a
  returned reference cost none. The notice names the provider and the reason, never the session.
- Native session ids never reach logs or notices, and no Client but one that asks for the
  Presentation's conversation, whose ID the answer names. They live only in the private
  checkpoint store and in the line typed into the user's own Panel; the binding record holds only
  digests of some. Each attempt writes one diagnostic line,
  `component=agent-resume outcome=sent|skipped:<reason>|kept:<reason>`, with no id.

## Evidence

Deterministic tests cover the checkpoint rows (every fault, the omitted list, carry-over, take, live
override, the directory-row requirement, first-Presentation dedupe and recording off), each
provider's id grammar (its accepted forms and alternates, a leading `-`, whitespace, a wrong prefix,
wrong case where it matters, overlong ids and an embedded `'`), that every provider id is a native
and, MiMo Code's and MiniMax Code's excepted, a hook-contract provider id, the process identity
matrix for every typed form, and the
capture decision table (run token match, mismatch and tokenless; open, completed and unmarked
command evidence; same provider, other provider, `None`, `Unknown` and `Unsupported` identities;
ambiguity and invalid ids), the process source decision table (the published run's own entry
without a hook session; a hook session over an entry naming another; hook ambiguity and a sole
invalid key staying none; candidates refuted by provider or by an ended command leaving the entry;
an entry of a reused pid or another process, no published run, and `Unknown`, other-provider,
`None` and `Unsupported` identities giving none), the command-line source decision table (an id
alone; a hand-typed resume; Claude Code's own command line without an entry; its run table entry
over its command line; a hook session over both; two bound ids, one id bound twice, a continue flag,
another provider's id format, the command line of a reused pid's process, no sampled command line,
another provider's identity and `Unknown` giving none; the catalog's first-command arguments under
the run's start marker naming the id for each of the five launch-time providers), the order of the
sources for a run whose command line cannot be read, and none for any other unknown identity, the
opened line (two retitled Pi in one folder each captured in their own conversation; one that ended,
one started by hand after it, a line that ended before its run was seen, a sample without a frame
and a line its shell never marked; an adopting Server keeping the reference for the recorded process
alone), what an adopting Server's checkpoint names after an Agent of either kind, with and without a
process source, left or another took its place, the session store beside a neighbour (what one that
left wrote, seen by the same Server or the one before, or just before the run started, giving none;
the run's own giving itself, also after another came and went; a Codex thread still open or closed
after the run that left it, and the one that stands beyond it; what a program outside the terminals
wrote until it was gone giving none), MiniMax Code's leases (a late, a crashed and a nameless one, and
a run without its own), the command-line
binding table (every typed
resume reading back its own id for every provider, every binding option in each written form, and
look-alike options, glued short options, foreign ids, repeated bindings, options after `--`,
dash-led values and voiding flags giving none, with Codex's subcommand and Letta's default key
forms), the identity matrix and argument reader for each launch-time session option, Claude Code's
run table reader (the exact pid and creation
time admitted, and outside Windows a `startedAt` at or after it, while an earlier, missing or
textual `startedAt` gives none; a reused pid's later or earlier creation time, no entry, an entry
filed under another pid and a missing directory giving none; an empty, truncated, BOM-prefixed, non-JSON or
array entry, a numeric, zero-padded, signed or .NET-ticks `procStart`, a textual pid, a missing
field, an invalid, option-like, repeated or non-string `sessionId`, trailing text, an entry past
64 KiB and a directory in its place each giving none; a conversation without a transcript giving
none, and a directory past the folder name bound found by its cut), Antigravity's on Windows (the
lock its process holds locked, admitted at that process's exact creation time, while another
creation time and a released lock give none), MiniMax Code's session store (the one conversation a
person holds in the folder since the run started, its row in the write-ahead log alone, beside every
kind that is left out; two of them, an older one, an unknown kind, a hidden one without a parent, a
foreign id, a row of another form, a missing column and another column order), the carried options
(what each
provider's grammar keeps and drops), the carry-forward decision table (its own run binds; another
provider, a manual start, unreadable arguments and a run not yet an `Agent` drop; a session named by
a candidate or by the run's own table, a gone anchor, a reused process id with a new creation time
and a run that is no longer `Agent` of the provider drop; a living bound run is written; an unbound
reference is kept but never written) and the delivery readiness table (a running command, another
program, another launch kind, no launch kind, every undecidable sample, each marked shell at its
prompt, managed zsh, bash and fish
included, silence and no frame for each, and each platform's directory equality, with a link, its
target and a sibling on POSIX), the zsh, bash and fish line (the run prefix, then words that POSIX
quoting reads back as each provider's program and exact resume arguments), the Clients' notice
selection (once per fact, only while fresh),
and the Retry handover (a reference handed over while the driver runs is taken before
it ends, one handed over after it ended starts a new run, and a stopping Server refuses it and
leaves it pending). Candidate joining, lock order, the gate, ordering, spacing, the observer lane, saver
wiring, the process source reads outside the locks, the run tables of Grok, Qwen Code, Copilot,
Cline, Kimi and Oh My Pi, and Antigravity's outside Windows, every session store reader but MiniMax
Code's, carry-forward's record, bind and prune wiring, the refusal retry
and the give-up's commit are not claimed by unit tests.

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
  the carried reference bound to its run, which then survives the second restart;
- an Agent that exits drops its carried reference from the next checkpoint;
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
session store cover, Cline and MiniMax Code excepted, as they were not installed: each conversation
reopened in its Panel through managed PowerShell, Claude Code's and Codex's with their carried
`--model`. They ran Claude Code 2.1.331, Copilot 1.0.115, Qoder CLI 1.1.97, Kimi 2.7.3, OpenCode
2.2.5 and the versions of Grok, Qwen Code, Pi, Oh My Pi, Droid, Gemini, Antigravity and Codex
installed then.

Manual runs on Linux started real Agents by hand in bash, each in a folder of its own and answered
by a fake model on the same computer, sent each a message, killed every process of theirs and
Orchbee's at once and opened Orchbee again: each came back in its conversation, and what they sent the
model next still held the first message. They ran Claude Code 2.1.358, Codex 0.180.0, Copilot 1.0.129,
Cline 3.0.77, Gemini 0.74.1, Grok 1.0.122, Kilo 7.11.3, Kimi Code 2.9.1, MiniMax Code 0.9.4, Oh My Pi
19.9.1, OpenCode 1.19.6, Pi 1.12.0 and Qwen Code 0.35.0.

It does not prove:

- the managed PowerShell line, which has no end-to-end witness that keeps a real provider out of
  reach;
- anything on macOS or Linux, which have no automated end-to-end witness: the zsh, bash and fish line,
  the POSIX directory rule, capture there and the stop and start paths rest on the decision tables,
  on macOS on manual runs with stub providers in a scratch home, and on Linux on the manual runs
  above, whose shell was bash alone;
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
- that a real Pi, Kimi Code or MiniMax Code resumes on macOS through its retitled process: the
  samples of the decision tables are written, not recorded;
- any run table or session store on macOS, any Agent version other than those run, or Cline or
  MiniMax Code on Windows, whose table and its values were read from fragments of its source: store
  layouts change between versions, and a changed layout gives no entry. That Claude Code's POSIX
  build keeps `startedAt` after its process starts, and that each `agy` holds exactly one
  conversation lock open, were read from one macOS machine each, unresumed;
- that a real OpenCode 2.x loads both plugins without a plugin error, or that its TUI context
  behaves as the 2.2.5 TUI plugin API types it: the adapter follows those sources, and a real
  2.2.5 run is still pending;
- native provider images, which identity classifies by pure rule in its matrix;
- the Server's diagnostic lines, which go to standard error rather than to a file the witness can
  read.
