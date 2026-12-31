# Agent screen detection model

The Server owns fallback screen interpretation separately from explicit Agent reports and process identity. A successful bounded terminal sample can describe working, idle or blocked UI; it cannot prove which provider owns a process, authenticate it or create a canonical Agent Session. The Windows periodic sampler compiles the deterministic engine once before startup and publishes admitted screen fallback. Physical explain consumes the same engine through the bounded observer queue. Startup now loads bounded local overrides and, with a configured update catalog, eligible remote cache with typed provenance warnings. Manifest queries and retained live reload now use the observer owner; explicit remote updates retain separate cache and activation facts; automatic scheduling follows the policy below.

## Inputs and rule ownership

The private engine accepts a known provider or absence, recent live terminal text, OSC title, OSC progress and whether the program in front has taken the terminal over as separate fields. A program has once bracketed paste or the alternate screen is on; a shell leaves both off while it runs a command. Screen input is limited to 64 KiB and each OSC field to 4 KiB; over-limit input is rejected whole, never truncated into misleading evidence. Text is already decoded terminal content, not raw escape sequences. Unknown providers remain unknown even when text resembles another provider. Known providers with no matching rule remain unknown, with no visible confidence flag; absence of evidence cannot prove idle or completion. Mastracode, Qoder CLI, Droid, CodeBuddy Code and DevEco Code bundle busy and idle rules beside their startup blockers.

Bundled TOML files are retained under `resources/agent-detection`; files derived from Herdr keep its Apache-2.0 license and source attribution, and `NOTICE` names the files Orchbee authored. Server maintainers own review and pinned updates. Parsing rejects unknown fields, invalid states/regions, empty rule identifiers, unsupported engine versions, invalid skip-state combinations and excessive complexity before compiling any executable rule set. Each manifest allows at most 128 rules, 512 gates, depth 8 and 1,024 matchers; each gate allows 32 direct matchers of at most 512 Unicode characters. Regex compilation has explicit memory limits. The already locked `regex` and `toml` packages supply syntax that the standard library cannot implement; no new versions or runtime framework are required.

Detection rules say that an Agent waits; they never say what it asks. The layouts that read one confirmation dialog completely are a separate bundled set with their own rules, owned by the [confirmation reference](agent-confirmation.md).

Idle rules need positive live composer chrome and lose to any busy or question chrome; a bare word, a clipped footer or an unknown title stays unknown. Opencode 2.x idle needs the prompt-box bottom and the command footer without an interrupt hint, progress squares or question footer; an interrupt hint in that footer is working. Pi 1.x idle needs the editor border and the footer context-usage line without a status spinner; status loaders for turns, shell commands, retries and compaction are working. Omp 18.x writes its state into the OSC title as `π <glyph> <label>`: `>` idle, `!` attention (blocked), a spinner frame or `:` working; a disabled title animation (`π: <label>`) carries no state. Its screen rules mark the Working row, the shell Running border and a spinner status line as working, and the `π ·` status line under the composer as idle, so a lagging idle title cannot hide a visible turn. `agent_screen/tests.rs` covers these rules with redacted screens from opencode 2.2.5, pi 1.5.0 and omp 18.16.0. All three upstream versions also report their own state through OSC 7501, which outranks these rules while it is fresh; see [Program status precedence](#program-status-precedence).

The bundled Devin Thinking rule requires an anchored live footer with elapsed time and an interrupt hint; a transcript mention or the word Thinking alone is insufficient. A startup choice that the user must answer before the Agent proceeds is a visible blocker. Devin's workspace trust prompt and its first-run theme question (`Detected light theme but configured for dark. Switch?`) need the question and the live choice footer; the question text alone stays unknown. Gemini CLI's folder trust box (`Do you trust the files in this folder?`) likewise needs the framed question and its numbered choice rows. Gemini CLI 0.68 idle needs its composer at the bottom of the screen: the `>` input row between its ▄ and ▀ rows, without the cancel hint or a confirmation question; the footer can be hidden or customised and is not matched. Its `◇  Ready` title also shows while the trust box waits, so the title decides nothing; a framed composer stays unknown. Sampled rows lose trailing whitespace, so needles must not depend on a trailing space. Screen manifests reject `done` and `error`: those outcomes require explicit state authority, not text inference.

MiMo Code is built on OpenCode 1.x, so its rules are the OpenCode 1.x rules of `opencode.toml`: the
permission blocker, the interrupt hints and the busy spinner, which MiMo draws as a UFO with a dot
trail instead of progress squares. Some spinner frames show the UFO without a dot beside it, so
MiMo adds the OpenCode 2.x footer rule: `esc interrupt` in the last three rows is working, and so is
a lone `interrupt` row there, which a narrow pane leaves when it wraps the hint. The OpenCode 1.x
rules have no idle rule, so MiMo adds one: the prompt-box bottom with a key-hint footer ending in
`commands` on the next row, or on the row after when a narrow pane wraps each hint, without an
interrupt hint or the spinner. The start screen centres the box above a tip and draws twinkling
stars and a shooting star of braille dots in the rows around it, so the rule finds the box anywhere
on the screen instead of within a fixed count of nonempty rows. Its `MC |`-prefixed title only
names the session.

Cline 3.x and Command Code 1.88 keep their composer on screen during a turn, so busy chrome
decides. Cline's braille spinner leads the turn's newest block (`⠦ Thinking...`, then the first
line of the answer) while streamed text grows below it, so its working rule reads the whole live
screen; its composer with the mode footer is idle. An answer taller than the live screen scrolls the
spinner away before it finishes, and nothing else on screen marks the rest of the stream, so such a
turn reads idle for its last seconds. Herdr's catch-all that called any other Cline screen working
is dropped: the shell line that launches Cline and its start screen published Working, and the
first composer then showed a finished turn. Cline prints nothing after an interrupt that differs
from a finished turn. Command Code's status row,
`<spinner> <Word>…  esc to interrupt • <elapsed> • ↓ <tokens>`, directly above the composer's top
rule is working; the composer between its rules, with the `? for shortcuts` footer or with typed
text that hides the footer, is idle. An interrupt leaves `❯ Interrupted · What should Command Code
do instead?` above `✻ Worked for <elapsed>`; screen rules publish no outcome, so it stays idle.
Neither title carries state. `agent_screen/tests.rs` covers these rules with redacted Windows
captures.

The status line under a Kimi Code 2.5 answer reads `⠋ Working…` with an ellipsis character, which
the spinner rule accepts beside three dots.

Kimi Code 2.5.3 animates a moon phase beside a rotating tip (`🌒 · Tip: …`) while a turn runs, and that line is
working; the bare-glyph rule does not match it. Its composer's `│ >` row with the `context: N%` footer is idle only
when no busy line is live, and its folder trust question is a blocker with its live choice footer. GitHub Copilot CLI
1.0.114 shows `● Working ctrl+c interrupt` (the dot alternates) while a turn runs, and the `Interactive · <mode> ·
/ commands` footer above its composer border when idle; its folder trust box is the existing selection blocker.
Antigravity CLI 1.5.12 shows `esc to cancel` in its footer while a turn runs, its `? for shortcuts` footer beside the
`>` composer row is idle, and its project trust question is a blocker. The footer is found up to sixteen rows from the
bottom, since a step list or task panel under the prompt box pushes it up, and a spinner beside any summary, such as
`⠋ 2/4 steps · Running command...`, is working there too. A permission or question dialog that ends with a
`Navigate · tab Amend` or `Navigate · … esc Skip` key-hint row above the footer is a blocker.
A live footer with a positive background task count is working, including when the composer is available.

Hermes writes its state into the OSC title (`⏳`, `✓`, `⚠`). For a title that carries none, Orchbee
adds two screen rules from Windows captures: the composer's `type to redirect this turn` or the
footer's `enter interrupt` in the last three rows is working, and a `❯` composer row under a rule
with the `☤` status footer beneath it, without those hints, is idle.

Kilo CLI 7.x is also built on OpenCode 1.x and keeps Herdr's permission and interrupt-hint rules.
Its idle rule needs the prompt-box bottom with the key-hint footer ending in `commands` on the row
directly beneath it, without an interrupt hint, progress squares or question footer. The start
screen centres the box above notices and tips, so the rule reads the whole screen instead of its
last rows. An open command list covers both rows and stays unknown, as does a pane narrow enough to
wrap the footer. A live retry notice directly below the composer also marks working.
Its `Kilo CLI` title carries no state.

Orchbee authored the AtomCode, CodeBuddy Code, DevEco Code, Mastracode, Reasonix, Snow CLI, MiniMax Code, MothX, Prime Agent and J-Code
rules from Windows captures. Where the CLI writes its state into the OSC title,
the title decides: AtomCode's green or yellow status light, MiniMax Code's `Ready`, `Working`,
`Done` or `Stopped` prefix, J-Code's `· work ~` suffix and Snow's `Action Required` prefix. A visible
busy line still outranks an idle title that lags. Reasonix, MothX and Prime Agent leave
the title to the shell, and titles that only name the session carry no state, so screens decide: a
braille or glyph spinner status with elapsed time, or a footer interrupt hint, is working, and the
CLI's composer or key-hint footer without it is idle. Elapsed time past a minute has several
units, such as MothX's `1m02s`. A startup question that waits for an answer is a visible
blocker: workspace trust (Qoder CLI, Droid, MiMo Code, DevEco Code, CodeBuddy Code, Command Code),
sign-in or login method (Command Code, CodeBuddy Code), the agreements page and Studio path question (DevEco Code), telemetry or trace sharing (Reasonix,
Prime Agent) and J-Code's y/n/d setup questions. Each needs its live choices or empty answer row, so
an answered question stays unknown. Only Snow's tool confirmation has been observed; the other CLIs
ran the captured shell command without asking, so their approval screens have no rule apart from
MiMo Code's OpenCode 1.x permission rule.
`agent_screen/tests.rs` covers these rules with redacted excerpts. Qoder CLI can word its screen in
Chinese, a language its person chooses; its rules know those words from its 1.2.5 program, not from
captures, and its confirmation question, whose answers stay English, is a blocker in both languages.

Orchbee also authored the OpenClaw rules, from Windows captures of OpenClaw 2026.11 running
`openclaw chat`, its local embedded TUI. Its status line sits directly above the
`agent <id> | session <key> | <model> | deliver:… |` line, which can wrap into the token usage,
and the composer between two rules lies beneath; both rules need that order within the last
16 nonempty rows, so a chat line that repeats the status text decides nothing. `local ready | idle`
is idle, also while typed text waits in the composer, a slash-command list is open or a refused
command such as `session history not ready` stays in the transcript. A braille spinner, a word and
a timer before `| local ready` is working. Its OSC title was left to the shell or an earlier
program in the captures, so the title decides nothing. Only local embedded mode was captured, and
no approval, sign-in or interrupt screen, so OpenClaw has no blocker rule and other screens stay
unknown.

Orchbee also authored the Doubao CLI rules, from Windows captures of Doubao CLI 2.40.2 and the
interface's own source. A running turn fills the row directly above the composer with its activity:
a spinner glyph, a phase label such as `Responding…`, and `(<seconds>s • esc to interrupt)`, cut
short in a narrow pane and followed by ` · End to latest` while the transcript is scrolled. That row
over the composer's top rule decides working at every spinner frame and with any phase label, while
a step row that starts with the same glyph decides nothing. The composer between its two rules, with
the `model · effort · directory` footer at the bottom of the screen, is idle, also with a draft of
several rows or a paused queue under it; the startup loading row, an open command list and a list of
active sub-Agents stay unknown. A few seconds after it starts, Doubao writes a stray `(null)` line
at the cursor, which can overwrite the start of the composer's lower rule until the interface
redraws that row; the idle rule accepts that rule, and the working rule does not read it. Approvals
and questions replace the composer with a panel whose key hints
(`↑↓ navigate | Enter / shortcut confirm`, `Ctrl+S submit | Space/Enter select | ↑↓ move`,
`Type to answer | Ctrl+S submit`) are a visible blocker; the question panel was captured and the
approval hints come from source, since the captured shell commands ran without asking. The npm
launcher's update question, which waits before the interface starts, is a visible blocker while its
answer row is empty. The Ctrl+O transcript viewer, recognized by its two rows of key hints, skips
publication.

The bundled Grok rules include browser authentication chrome from Grok
Build `2bdd1d6a6369de0e8c68132ea4539e9abd9e14a8`. An anchored approval/login waiting caption plus
authentication context is a visible blocker and outranks idle or busy OSC signals. A caption
without that context stays unknown through `browser_login_unconfirmed`, rather than claiming
readiness from a generic title. Replacing the login screen with the ready composer permits idle
again; process exit keeps its existing precedence. `agent_screen/tests.rs` covers context, clipped
context, separate OSC conflicts, transcript mentions and the ready-screen replacement. This is
physical-screen fallback and never creates or changes a canonical Agent Session.

## Quota resume

The Session owns quota resume for live Codex CLI processes. GUI and TUI expose the same
machine-scoped policy under Agents, using the [settings registry](../../../crates/local-runtime/README.md#published-key-file).
The switch opts into a prompt on the running Agent after its reported retry time, and a person can
decide otherwise for [one notice](#one-notice). The prompt is
editable before enabling the switch and can be restored independently. A wait reads the current
prompt at send admission. Disabling the switch pauses delivery while the Session continues to
observe the same notice. Re-enabling can send within that notice's delivery window. Clients show
the controls when the Server publishes both keys. Diagnostic settings exports redact the custom
prompt.

Codex prints the local time of the machine it runs on, abbreviating a retry on that machine's
current day to a clock time and truncating seconds. The sampler reads it on
[that machine's clock and time zone](../../../crates/local-runtime/README.md#local-clock): this
computer's for a terminal here, and for one on a remote node those its Worker sends with the
[sample](../../../crates/capability-node-protocol/README.md#sampled-observation) that shows the
notice. A clock there that is some hours wrong changes neither the deadline nor the day a time
without a date means. A Linux or macOS machine without `/etc/localtime`, such as a minimal container,
is on UTC. Where the time zone cannot be read, no other zone stands in: the notice has no deadline,
and later samples try again while it stands.

Codex can print another zone's time than its machine's, and is then resumed at the wrong time or
never. It follows a `TZ` variable, which is not seen on any machine, whether it was set for Codex
alone or is exported in the account's profile; what counts is the environment that Codex's
background server was started in. Without `/etc/localtime` it takes an installed zone that
`/etc/timezone` names, which is not read here either.

The sampler waits through the displayed minute. A notice must follow an
observed clear composer, a visible active turn, or a process birth while the observer was running.
A time-only notice needs that evidence on the same local day. An already running Agent's first
notice after a Session restart stays unarmed. A local time with no unique instant supplies no deadline.
[Codex's error formatter](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/error.rs)
owns that format.

The same process brackets every frame. A due prompt requires a current idle or completed
screen status, the latest red usage-limit entry, the main conversation's live composer, and nothing
but Codex's own rows under it. An empty composer takes the prompt. A composer holding a draft that a
person left unsent submits the draft as it stands, and the prompt is not typed.
Codex's catalog names models and efforts, a person orders the status items and remaps the keys, and
Codex rewords its hints, so the composer and the rows under it are known by how they are drawn: a
bold prompt, a faint hint alone in an empty composer, and at most four inset rows of status and
hints. Only what is drawn like the main composer but would send nothing there is told by its words:
a side conversation, a sub-agent's view and Vim's normal mode. A document or another conversation
beside the main one is left out by the line between them.
Every turn starts with a marked message entry, so an unmarked cell that Codex prints after the
notice, such as a generated image, leaves the notice the latest entry. An incomplete or hidden
notice preserves the original deadline, and no delivery starts while it stays so. A resize or
Worker reconnect on the same Host terminal preserves the original input floor. A turn that works ends
the notice, as do a limit with another time in its place and another Codex in the terminal. An empty
composer under something else does not: `/new`, `/resume` and `/model` show one, and so does a Codex
without the alternate screen for a moment after a resize, and the notice can stand there again after
each. Until then it is hidden, and its deadline and what a person decided about it still count. A
newly observed turn may produce a separate notice with the same retry time. A new Host epoch requires
new evidence because it owns a different input record.

Codex scrolls its own transcript under the wheel and then names Esc as the way back to the end. A
due notice that a person scrolled away is not on the screen to be read, so one Esc goes in, and the
end of the transcript decides. A scrolled transcript counts as the notice's only where the notice was
on the last screen before it, so another conversation that a person reads there is left alone. Esc is
sent only where it does nothing else, which Codex's hint row tells:

| Hint row                                              | Esc                                                                                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No mode of the Vim keys, and 48 blank cells in a line | Sent                                                                                                                                                                     |
| `INSERT` or `REPLACE`                                 | Not sent. It would change the mode to normal and leave the transcript scrolled, and the person would come back to a composer that takes letters for commands             |
| `NORMAL`                                              | Sent over a draft, which Enter then submits. Not sent over an empty composer, where the prompt could run as commands and Esc puts another hint in the place of the label |
| No mode, and less room than that                      | Not sent. Codex leaves the label out where it does not fit, so the mode cannot be told                                                                                   |

Without that Esc the notice waits for the person to go back to the end, and ends as `scrolled-away`
if they do not within its five minutes. A transcript that was scrolled away before the notice came hides it from the start:
the notice is not armed until a screen shows it, and nothing is recorded.

The person has gone on when Codex works again or something else follows the notice. A click, a turn
of the wheel, an arrow, Esc, or text typed and deleted again leaves both the notice and an empty
composer standing, and is no answer to the notice: people look at what stopped, and go.

While nobody has acted, the [Host screen gate](../../terminal-host/docs/runtime-model.md#screen-gated-input)
takes the prompt and its Enter as one input. It checks human input since the last visible working
frame before the notice, or since the first trusted notice when a clear composer came before it.
Codex takes text typed during a turn as a follow-up, so input that a later working frame followed
belongs to the turn. Once somebody has acted since that floor, the gate would refuse for good: it
dates input by the revision it landed on, and a screen that stands still keeps its revision. So the
next inputs name the rows from the notice to the composer instead, as the Host's `region-gated-send`
takes them, which dates input by time. That gate takes one key or one paste, so the prompt goes in
alone and its Enter follows on a frame that shows it. A blank follows the prompt either way: at a
last word that starts with `@` or `$` Codex opens a list, and Enter picks from the list instead of
sending. Codex drops the blank from what it sends.

| Case                                   | Rule                                                                                                                                                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Somebody is at the terminal            | The prompt waits for 3 seconds without input. A draft that a person wrote, or a transcript they scrolled, waits for 30, since a pause to think is not the end of either.                                                                  |
| The prompt was typed, or may have been | It is never typed again. Its Enter waits for as long without input as any draft, counted from the prompt.                                                                                                                                 |
| Somebody takes the typed prompt out    | They have decided, and the notice is spent.                                                                                                                                                                                               |
| The notice ended no turn that was seen | It may be an old one that `codex resume` shows, whose time of day reads as today's, so input since the floor spends it and only the screen gate is used. After nothing but the process's birth the floor is zero: any human input at all. |
| A Host or Worker without the row gate  | Input since the floor spends the notice, as the screen gate says.                                                                                                                                                                         |

Transient refusals that prove zero queued input can retry from a fresh frame every three seconds
for up to five minutes from the first screen after the deadline that shows the notice or a scrolled
transcript. The five minutes run on whatever the terminal shows meanwhile, such as Codex's
transcript view. Only a gap of five minutes without any sample, as on a machine that slept, starts
them again. A final refusal or an outcome that may have submitted the composer consumes the notice.
On Windows, Right ends the Codex paste burst before an Enter in the same input submits the composer;
an Enter that goes in alone comes at least half a second after the Host took the prompt instead.
Each notice's arming, the end of its delivery and a screen that keeps it from being used are
recorded as `agent-quota-resume` in the [diagnostic log](../README.md#diagnostic-log).

### One notice

The Session publishes what it will do about the notice a terminal shows, one row for each
Presentation, and takes a person's word about that notice alone. The
[wire contract](../../../schemas/workbench/README.md) lists the phases and reasons, and both Clients
show one line about them on that terminal.

| Case                                               | What the row says                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The switch is on and the notice is armed           | The time it comes due, and the prompt, or that the composer holds a draft, which goes in its place                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A person is at the terminal once it is due         | That it waits for them, for as long as the sampler does                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The switch is off, or was turned off meanwhile     | The time, as an offer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A person called it off, or it ended without a send | That, or the reason, with the time while a person can still ask for it: until the notice leaves the screen, so after the deadline an ask acts at once                                                                                                                                                                                                                                                                                                                                                                        |
| They called it off while keys were on their way    | Where the Host's answer is not known, that it may have been sent                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| No origin came before it, as after a restart       | That it may be an old one, as the reason, or beside the offer with the switch off; asking for it vouches for it. After its time an ask acts at once                                                                                                                                                                                                                                                                                                                                                                          |
| Its time is none that can be waited for            | With the switch on, that it will not resume and why: no time can be read, once the notice has stood for 3 seconds; it is more than 8 days ahead; its machine's clock skips it or shows it twice; or that machine's time zone is not known. There is nothing to ask for                                                                                                                                                                                                                                                       |
| It cannot be answered where it is                  | Nothing, once that has lasted 3 seconds, as while a picker is open, Codex is suspended, another conversation is shown, or its Vim keys are in normal mode over an empty composer. When it can be answered again the row is back under the same name, with what became of the resume meanwhile. After a turn elsewhere that outlasted the reset there is none, and after a limit with another time the notice counts as an old one, which waits for a person's word. A transcript scrolled away from the notice keeps the row |
| A resumed conversation ends with it, long over     | Nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

A person's word stands above the switch for its notice and never changes the switch. Their no counts
for every limit in that terminal that ends at the same reset, until they ask again: also after
another turn, in another conversation and in a Codex started anew, since a resumed conversation shows
its old notice again. Two conversations that stand at one limit look alike, so they share one notice:
what was decided in one holds in the other, and what is due goes into the one on the screen, whose
line says so. Asking starts
the wait anew from the screen they see, with the input before it forgiven, since they vouch for the
notice. Calling off withdraws the wait, and an attempt that has not reached the Host is refused at
admission. The word is held in memory with the wait: a Session restart forgets both, and the notice
then has no origin. Whoever may change the Session's layout may decide, as with every other request
that types into an Agent for a person; a window that only views the terminal shows the line without
its control.

With the switch off the sampler reads the frames it takes for the Agent's state anyway, asks for no
other, and types nothing.

## Program status precedence

OpenCode, Pi, OMP, Antigravity CLI (1.4 and later) and Codex (0.163 and later) report their own
state through the
[OSC 7501 Program Status protocol](https://www.superlogical.com/rex/docs/build/program-status).
The Host answers the protocol's query and projects the terminal's root record in optional OBTF
kind 7 with the real time it received the report. It removes the record on `state=clear`, RIS,
Host reset and, for `idle`, `working` and `blocked`, at the next shell prompt (see the
[Host runtime model](../../terminal-host/docs/runtime-model.md)).

For the Agent process a sample selects, the sampler uses the record from the same fresh frame
instead of reading rows and applying screen rules when the record is fresh: its receipt time,
converted to process creation-time units and rounded down, is no earlier than that process's
creation time. A record received before the process existed was left by an earlier program in the
same terminal, such as an Agent that exited without clearing it, and is stale. An absent or stale
record leaves the decision to the screen rules. There is no time-based expiry, because the
protocol forbids requiring a heartbeat, and switching screens does not end a record. Process exit
needs no record rule: without a selected Agent there is no screen evidence, and a later Agent
process is newer than any record it did not send.

| Program state | Panel state | Evidence                                                                 |
| ------------- | ----------- | ------------------------------------------------------------------------ |
| `idle`        | Idle        | Visible idle: no startup grace and no idle hold                          |
| `working`     | Working     | Visible working                                                          |
| `blocked`     | Blocked     | Visible blocker, with a visible blocker's precedence over custom reports |
| `done`        | Done        | Explicit, without startup grace                                          |
| `error`       | Error       | Explicit, without startup grace                                          |

A record is the program's explicit report, so unlike screen rules it may publish Done and Error.
It is still fallback: it enters the same stability, startup and publication path as screen
evidence, both surrounding process samples must select the same Agent, custom report authority
keeps its precedence, and process exit keeps its own. The record is unauthenticated: any program
writing to the terminal after the Agent started, including a tool the Agent runs in the same
console, can change it. It only changes the Panel state, never identity, provider or authority.
The physical Explain read behind `agent get --format json` evaluates screen rules only; when its state differs from the reported
state and no custom report source is present, a program status record decided.

## Deterministic decisions

| Input or match                          | Result                                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| No known provider                       | Unknown, no visible evidence                                                                              |
| Multiple matching rules                 | Highest priority; first declared rule wins equal priority                                                 |
| Contains                                | All needles, Unicode lowercase comparison                                                                 |
| Regex / line regex                      | All patterns; case-sensitive unless the expression changes flags; line patterns may match different lines |
| Nested all / any / not                  | All children / at least one child if present / no child matches                                           |
| No matching rule for known provider     | Unknown without state evidence                                                                            |
| Transcript/history viewer rule          | Skip publication, preserve existing fallback and clear pending idle confirmation                          |
| Visibility flag inconsistent with state | Flag is false in the derived result                                                                       |

Regions select live prompts, response markers, prompt boxes, top/bottom nonempty lines and separate OSC fields. `above_prompt_box_non_empty_lines(N)` selects the last N nonempty rows above the prompt box's top rule and needs engine version 5; with no box visible it selects nothing. `program_title` selects the OSC title once the program in front has taken the terminal over, nothing before that, and needs engine version 6: an idle rule reads it where the shell's own title, or the one an earlier run of the Agent left, would match too. Line boundaries retain correct UTF-8 offsets for LF and CRLF, including blank lines and a final unterminated line; no byte offset may split a Unicode character. All matching is pure and does not access files, processes, clocks or mutable global state. Compiled rules may be retained by the sampling owner and reused.

## Input area

A manifest may carry one optional `[input_area]` table that places the Agent's input area on the
live screen, so a [`recent` read](../../orchbee/docs/native-terminal-output.md#agent-input-area)
can end above it. It plays no part in state detection.

| Field          | Meaning                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `anchor`       | Required line regex. The area contains the last screen line it matches; no match means the area is unknown.                                  |
| `above`        | Optional line regex. The unbroken run of lines directly above the anchor that match it belongs to the area too.                              |
| First row      | The top of that run, or the anchor's line. Every row from it to the bottom of the screen, such as the box, status and footer, is the area.   |
| Engine version | The table needs engine version 4: a manifest that declares a lower `min_engine_version` is refused, and the engine accepts versions up to 6. |
| Bounds         | Each pattern follows the matcher bounds above: at most 512 Unicode characters and the same regex memory limits.                              |

Lines are the sampled live-screen rows from the top, with trailing whitespace removed, so a line's
index is its screen row. Physical Explain computes the row from the same capture as its sample and
returns it only when the request asks for it. Tables are bundled for OpenCode 2.x, DevEco Code, Copilot CLI, Kimi Code, Qoder CLI, Droid, CodeBuddy, Antigravity CLI and Mastracode. Each anchors on the frame of its own prompt: OpenCode and DevEco mark the bottom edge (`╹▀▀▀`) with the left bar (`┃`); Copilot CLI uses the same bottom edge with a top edge (`╻▄▄▄`); Kimi Code uses a rounded frame (`╰─╯` with `╭─╮` and `│`); DevEco's empty box uses a square frame (`└───┘`); Qoder CLI, CodeBuddy and Antigravity CLI put the `>` composer between separator rules; Droid puts its mode line above the `>` composer; and Mastracode puts the `→` composer between half-block edges. OpenCode's transcript message boxes draw the bar without the bottom edge, so they never anchor. Where no anchor matches, such as a question that replaces the prompt box, the area is unknown.

## Publication integration contract

The Windows Host adapter validates the exact attachment, Worker generation and Host identity and associates screen evidence with the same observed PID/creation identity. It may not reinterpret a failed/missing frame as an empty screen or derive idle from unavailable data. Existing process exits retain precedence. A newer visible blocker may override a matching custom report through the report aggregate.

Each owned read-only viewer reads process identity and then the terminal's lifecycle revision before consuming its initial full frame. That frame is the fresh one when its revision is at or past the lifecycle's, since it then shows a screen no older than the process read; otherwise the viewer requests a fresh snapshot with StoreReset for itself alone. It then reads the bottom live-height rows at that exact frame revision and generation. The same fresh frame supplies directory/projection facts and screen interpretation; a second snapshot is unnecessary. UI scroll position does not choose detection text. Both surrounding complete process samples must select the same PID, creation time and provider. A failed or stale frame/row read supplies no screen evidence; the successful complete process sample can still establish presence or exit. Transport rows are bounded to 8 MiB and decoded text to 64 KiB, preserving physical newlines and trimming trailing whitespace/blank tail rows. Title and progress come from the same frame; typed progress projects the current OSC 9;4 state, not raw escape history. No Client display frame is acknowledged.

The coordinator retains screen stability and a three-second startup grace for evidence without a visible working, idle or blocker flag per physical process identity. Explicit visible evidence bypasses that grace, so a short first turn can publish Working and return to Idle before three seconds elapse. Process-only observations preserve screen timing; identity departure/replacement resets it.

### Opening

The first process sample that publishes an Agent run also publishes the Panel state `opening`: the
process is seen and no screen rule or program status has recognised its state yet. Every run enters
the same way, whether an Orchbee start sent its command or the person typed it. Clients draw
`opening` with the working glyph and its breathing motion and no other mark; their state word is
"Starting". The run stays opening while its screen yields no state evidence, only evidence still
inside the startup grace, or only idle evidence without the visible flag. Such idle evidence, a
missing progress bar, is as true of a program that has not started its interface, or that prints an
error and ends, so it never recognises a run; it counts once the run is recognised. The first recognised state (idle, working, blocked, done or error) ends
opening for the life of the run; later unreadable screens publish unknown as before. A run that is
still unrecognised 15 seconds after it was first seen publishes unknown, and any later match
publishes its state. Opening never becomes blocked by itself: only a visible blocker, a program
status or an explicit report publishes blocked, so a screen Orchbee cannot read stays gray instead
of claiming the person is needed. The settle time is longer than the grace because captured Agents
fetch plugins, install skills or start a daemon before their first screen, and capture probes waited
5 seconds for a first frame; 15 seconds covers those starts without leaving an exited or unreadable
Agent breathing for long. Both constants live in the Server's screen adapter
(`agent_screen/startup.rs`), and a rule reload restores opening only for runs not yet recognised.

`opening` is a published value only. Panel reports, screen rules and program status records cannot
assert it: report validation and rule loading refuse it. Completion is unaffected, because only a
published working state arms Done. The Agent list status and physical attention read it as unknown,
`agent wait` has no condition for it, and terminal lists and panel reports show "starting". The
state lives on the wire, not in Clients, because only the Server knows when a run was first seen;
deriving it in each Client would need that time on the wire anyway, and publishing working instead
would mislead automation that waits for working. Changed explicit-report input permits fresh matching screen evidence to republish the settled fallback without bypassing idle confirmation. Prepared timing and fallback commit only after report/metadata admission succeeds. Bundled rule license and attribution ship in every cohort's `THIRD_PARTY_NOTICES.txt`.

Working-to-plain-idle transitions hold for three further confirmations or 700 ms; explicit visible idle/blockers, provider change or exit clear that hold. Stable visible blockers refresh at 800 ms so newer weak reports can be challenged without publishing every sampling tick. Startup grace and sampling cadence are adapter responsibilities. Screen and process sampling must retain the existing required-completion and uncertain-viewer-cleanup ownership. No controller/input/focus effect is admitted.

## Evidence and delivery

The accepted rule-maintenance model gives the Server one immutable compiled ruleset and its
provenance. Windows startup resolves the [data root](../../../crates/local-runtime/README.md#data-root)
without rewriting user settings; an explicit settings file does not move it. For each bundled
provider, `<root>/agent-detection/<report-label>.toml` overrides
`<root>/internal/cache/agent-detection/<report-label>.toml`, then bundled rules. The remote cache
takes part only while a valid update catalog is configured and the cache's `catalog.json` records it
as the source of its rules; otherwise its rules are never read, and a local override precedes
bundled rules. Without a configured catalog the Server never reads the cache. Reads admit regular UTF-8
files of at most 256 KiB with the same provider, engine and complexity validation as bundled rules.
Present versions must be dotted numeric; remote caches must also declare an engine version and
be no older than bundled versions. Trailing zero segments compare equally. Normalized manifest
identifiers or aliases may match the provider. Invalid override/cache inputs produce typed warnings and fall back to the
next valid source. Providers without bundled rules retain unknown fallback. The sampler and
Explain consume the same installed ruleset. Explain provenance identifies the actual path, cached
version, local shadowing and warnings; it does not manufacture update status. Canonical CLI v1 and
historical physical v2/v3 schemas remain closed; current physical explanations use v4/v5 for the six-state vocabulary. The full maintenance
workflow includes current-manifest queries, retained bounded reload and stabilization reset, but still requires an
owned real updater with atomic cache commits, truthful origin/status and cancellation/cleanup.

The physical Explain read, which fills `agent get --format json` `detection`, is owned by the same detector and temporary-viewer lifecycle.
An exact binding and current Workbench/report context are prepared under the Worker/Session fences.
The effective known provider, or the detected provider behind a custom label,
selects the rules. A fresh frame/row/OSC capture is bracketed by stable complete process samples;
the same binding and report context must still hold before publication. A changed context refuses
without retry. Raw rule prediction is distinct from the effective, stabilized reported state.

The process-observer thread owns at most one executing and one queued diagnostic request, together
with its existing sole pending viewer cleanup. [Current-directory reads](../README.md#workspace-current-directory-reads)
keep their own such pair on the same thread, which runs one read at a time. CLI cancellation ends the caller wait; it is not a wire cancellation request. The Server gives
each diagnostic one four-second queue/read budget; timeout and Session shutdown stop new work, while
admitted Required exchanges still settle. Unconfirmed Detach keeps ownership and blocks
new attachments. Queued expired work cannot attach. Diagnostics never send input, acquire control,
change Client focus or publish a new Agent state. Periodic observations keep their existing owner.

Explain exposes the actual manifest source/version, every evaluated rule's identifier, priority,
region, state, match and top-level matcher evidence, gate counts and region byte count. Region
previews take 240 Unicode scalars and append `...` when longer. First-declared highest-priority
matching rule wins; fallback and skip reasons describe the same deterministic evaluation. The
existing input/manifest/complexity limits and 512 KiB PanelAgent result bound apply; over-limit
results refuse whole. Update metadata comes from the retained maintenance owner. Pure rule witnesses, exact-context refusals, queue cancellation/cleanup traces and CLI
transport/schema checks precede final Windows Host/provider acceptance.

Rule, region, bounds, priority and malformed-manifest tests exercise the engine before transport integration. Pinned-reference cases and differential evaluation must cover every bundled provider, nested gates, transcript skip and OSC precedence; a passing static engine does not close the live CLI/TUI requirement. Host acceptance must prove real Windows screen changes and report arbitration without user query effects. Source/cohort revert is rollback; no durable state migration is involved. Complete the affected host gate and a controlled live Devin Thinking footer check before delivering this state correction; broader provider parity is a separate scope.

## Installed manifest maintenance

The process observer owns the installed detector and a Session-lifetime revision starting at 1.
`workbench.agent-manifests` (OBWP 37/38) reads this snapshot, submits a reload identified by an
operation ID, or reads that retained operation. Queries never reread files. Reload reads the same
configuration parent resolved at startup. It runs between observer turns; sampling and Explain
switch together. Under the maintenance lock and Session gate, installation clears screen stabilization
without discarding process identity or explicit reports, then publishes the new engine and revision.

Reload shares one queued/running slot with Update. The receipts of the latest 1,024 operations are
retained; duplicates return the existing receipt, and a busy refusal occurs before admission. Reload transitions pending -> applied(revision) or failed(reason).
Stopping cancels pending operations before installation. A failed load retains the prior engine.
Read/status use read policy; Reload/Update use navigation-management policy. CLI uses one bounded budget,
submits once, and retains the operation ID with pending/unknown results after lost acknowledgement
or interruption. Status recovery never resubmits a mutation. Receipts end with the Session generation;
this is not durable replay across Server restart. Explicit remote Update and its separate cache/activation outcomes are specified below.
Automatic scheduling follows the ownership rules below.

## Live Agent self-test

Rerun the live self-test after an Agent CLI upgrade or a bundled rule change, from a staged Windows
cohort:

```sh
node apps/orchbee-server/scripts/agent-detection-self-test.mjs --orchbee <cohort>\orchbee.exe --scratch <new directory> [--agents opencode,pi,omp] [--path-prepend <dir>] [--env NAME=VALUE]
```

The script creates the scratch directory, points `APPDATA`, `LOCALAPPDATA`, `ORCHBEE_HOME` and
`ORCHBEE_RUNTIME_BASE` into it, starts its own Session and opens each Agent in a `cmd.exe`
workspace. `--path-prepend` adds directories, such as a Node toolchain, to that shell because Worker
terminals start from the user's registry environment; `--env` sets a variable in that shell before
launch, such as `PI_PROGRAM_STATUS=0` to run pi without OSC 7501 reports. It drives terminals only
through `orchbee terminal send` and records the Panel's reported state and detection screen for each
step: launch (idle, or blocked by a trust or login prompt), one turn (working, then idle or done),
and for opencode a question (blocked, then idle or done after Escape), and exit (no reported Agent).
Beside each reported state it samples the state the physical Explain read derives from screen rules
alone, and names the input that decided the step: `report:<source>` for a custom report,
`program-status` when the reported and screen-rule states over the step differ, and `agree` when
they match and either could have decided. A turn sends one trivial model request through the Agent's
existing login, or a local `ping` shell command for pi and omp. pi and omp report a user shell
command as idle, so with program status their shell turn passes while staying idle, provided the
screen rules alone saw it working. The script types nothing unless launch reported idle, never
accepts a trust, login or approval prompt, and leaves prompts only with Escape or the CLI's quit
keys. Prompt text and Enter are sent separately, because some composers treat one burst as a paste; quit keys go in one burst for CLIs
that need a quick double press. A step passes when the reported transitions match its expectation;
a failure needs its capture reviewed before it is called a detector defect, because CLI quotas,
missing models, first-run prompts and slow exits also fail steps. It stops its Session and writes
`report.json` and per-step captures into the scratch directory; the caller deletes it. Captures
contain local paths and account details, so a regression fixture must be redacted before it enters
`agent_screen/tests.rs`.

## Remote update ownership

The remote catalog is experimental and unstable: Orchbee ships no default source, rules are not
signed, and its variable, format and cache may change in any release without migration. Remote
maintenance runs only when the Server starts with
`ORCHBEE_AGENT_DETECTION_CATALOG_URL` set to a valid HTTP(S) catalog URL; the value is
frozen for the Session. Without it the Server uses only bundled rules and local overrides: it
schedules no check, refuses explicit Update as unavailable, makes no network request and ignores any
existing remote cache, whose origin can no longer be confirmed. A set but invalid value has the same
effect and is reported as a typed source error. A catalog and every manifest are
bounded to 256 KiB; known-provider duplicate entries, unsupported schema, unsafe relative paths,
invalid UTF-8/provider/engine/version/complexity are refused before committing executable rules.
Cached versions never decrease. Equal numeric versions must have identical bytes; changed bytes
without a version increase fail. Each newer valid manifest commits atomically, so partial provider
failures retain independent outcomes and never masquerade as a successful whole update.

A data root keeps one cache, holding the rules and the `catalog.json` status that records the
catalog URL the last update used; the writer lock makes one updater its only writer. Within a
catalog the status is replaced after the rules it describes. When the status names another catalog,
or none exists, an update removes that status and then every cached bundled-provider rule before
recording its own; a failed removal stops the update, so no status ever attributes one catalog's
rules to another. A missing status, or one that names another catalog, means no cache: rule
selection and maintenance status ignore it until the configured catalog's next update. Two Sessions
of one data root configured with different catalogs therefore discard each other's cache; a Session
that started while the other's rules were current may keep using them until it reloads. An
unreadable status remains a cache status error and refuses updates. Rules that earlier versions
cached under `agent-detection/remote` beside the settings file are no longer read.

The Server owns logical cache/update state. The Windows filesystem adapter pins admitted private
ancestors/files and provides one cross-process writer lock, `catalog.lock`, in the cache.
It preserves malformed or unsafe user data instead of repairing it. Bounded named pending leaves
belong to this cache owner; explicit settlement removes them after child/file consumers end and
later recovery only touches these owned leaves under the same lock. The downloader resolves the
inbox curl from the Windows System Directory, disables its implicit configuration, uses no shell,
and owns its bounded HTTP(S) fetch, output and process settlement. Its child environment contains only
`SystemRoot`, derived from the parent of the OS System Directory for Winsock provider loading.
URL credentials, query strings, fragments, controls and unsafe catalog-relative paths are refused.
Each fresh-output attempt is limited to 15 seconds, with at most three fetch attempts and a ten-minute
overall update budget. Confirmed Job exit and pipe-reader join precede returning fetch results.
On macOS the downloader runs `/usr/bin/curl` with the same arguments, attempts and limits and an
empty environment, as one process group that the local runtime's Unix command child settles: a
stop, an expired attempt or the first output byte beyond the limit sends the group `SIGTERM`, then
`SIGKILL` after two seconds, and no result returns before the root is reaped and the group is
empty. Output beyond the limit fails the attempt as too large, as on Windows. Builds without either
adapter fail a download as a process failure.
Network work belongs to a
separate retained worker; the observer remains the sole rule installation point. Download/cache
completion and activation are distinct facts, including cancellation and partial success.

The production `server update-agent-manifests` operation consumes this updater and retains the full
cache report separately from activation. Explicit and automatic updates use the same cache/version and cleanup rules. Automatic network
activity requires a configured catalog, the release/background policy and update setting; source/cohort rollback leaves overrides and committed cache
versions intact.

## Retained production update operations

Reload and Update share a single active maintenance slot and the bounded Session-lifetime receipt
ledger. An accepted operation ID is bound to its kind; cross-kind reuse is a conflict, and a repeated
same-kind request reads the original receipt. Update executes on a separately owned thread. The
observer polls only finished work, joins it, and installs its validated detector between sampling
turns. Cache commits and activation have distinct receipts. Partial provider failures remain visible
and cannot produce a successful whole-update exit. A load/activation failure never erases committed
cache results. A missing catalog disables Update, and an invalid one also reports a typed
diagnostic; terminal startup and local Reload remain available. With a configured catalog, Startup
and Reload read persisted status without creating cache paths; ordinary Current queries read the
owner's retained snapshot.

Stop closes admission, cancels network work and drains/joins the update before the observer exits.
An executing update remains pending until its actual cache report and child cleanup settle; it is
never installed after Stop. Worker panic yields an unknown effect receipt and disables subsequent
Update admission for this Session. CLI Update submits once, then reads status within its single budget;
late cancellation or missing confirmation preserves the ID without resubmitting the mutation.
Native v1/v2 remain closed; automatic policy metadata uses v3. Scheduling is specified below.

## Automatic checks

Automatic checks have no setting; they run only with a configured catalog. Only persistent managed
Sessions in release, non-test builds allow background checks. Standalone, debug and test execution
do not schedule network work. An enabled owner schedules once at startup, then every thirty minutes
by monotonic time. Busy maintenance defers the due check until the shared slot is free. Automatic work
uses the same downloader, cache, activation and Stop lifecycle as explicit Update. It has a distinct
owner and one retained latest result; it never consumes or evicts the manual operation ledger.

The observer never reads configuration, and a configuration publication never changes rule checks.
Explicit rule Reload never reads `config.toml`: it loads the detector and status from the startup
configuration parent, and a failed installation retains the old detector. This is rule-maintenance
reload, not a general settings or keybinding reload. An active Update owns the slot until settled.
Current metadata exposes the background/build gates, catalog availability, effective enabled state
and the latest automatic operation; native v3 retains closed v1/v2. Automatic panic disables
future updates for that Session; known failures retain the next interval. Stop cancels and joins the
same owned worker before the observer returns. Source/cohort rollback preserves user configuration
and cache files; older strict settings readers require removal of the newly admitted update section.

Automatic activation follows the pinned cache-reload predicate: a newly committed provider or a successfully checked current cache version different from the loaded cached version requires activation. An unchanged current check records NotAttempted and retains detector revision/stabilization. Explicit Update retains its requested activation behavior.
