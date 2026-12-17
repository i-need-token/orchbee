# Agent interface actions

The conversation view lets a person act on an Agent through the Agent's own interface: send a
message, stop a turn, answer a question, choose an option of a confirmation, approve or refuse a
sub-agent's request, compact the conversation, switch the Agent's mode or its model, start a new
conversation or go back to an earlier one. The Server carries out each such intent by typing the
Agent's own keys into its terminal, and reads what the Agent shows into surfaces the view draws
as cards. This reference owns the rules of that typing and reading: when a key may go in, how a
screen is read, and what an answer means. The rules are the module `agent_interface`, which is
pure; `local_terminal_service/agent_interface.rs` reads screens through the screen sampler and
types through the Worker. The [Workbench contract](../../../schemas/workbench/README.md) owns the
`interface-act` request, the `interface` stream and their answers, and the Terminal Host's
[runtime model](../../terminal-host/docs/runtime-model.md#screen-gated-input) owns the region
gate each key passes.

## What it never does

- **No key without a person.** A key is typed only for an intent a person chose, and only that
  intent's keys: one key from the Host's fixed table or one paste of the person's own text. The
  [routine confirmations](agent-confirmation.md) the Server answers by itself are a separate rule
  set and still type only Enter.
- **No key on a screen it cannot read.** A screen no surface matches whole takes no key and
  answers `unknown-screen`; the Client then gives the person the terminal itself.
- **No second try.** The key that settles an intent, such as the Enter that sends a message, is
  typed at most once. When its effect does not show, the answer is `unknown`, and nothing types
  it again.
- **No change to a draft.** A draft in the prompt box is the person's: an intent that would
  have to type over it answers `draft-present`.
- **No change to the Agent.** It adds no launch argument, writes no Agent setting and changes no
  keybinding. Each key is the one the Agent's own hint names, so a person's bindings are followed;
  where no hint names a key, as for agy's modes, the Agent's own files must show what it does. An
  option that writes the Agent's settings is offered as the Agent shows it, but tests never choose
  one.

## Keys and gates

An intent is a short script of steps. Before each step the runner reads a fresh frame of the
whole screen, confirms the Agent process is the one the intent began with, reads the screen into
a surface, and decides the step's key from that surface. The key goes to the Host with a region
gate: the Host types it only while the rows the step was decided on still hash to what the runner
read, in the same geometry and frame generation, for the same process, with no key typed by a
person since the intent began and none in the last moments before it. An older key never stops an
intent, however still the screen has been since: a person may type in the terminal and answer from
a conversation view a few seconds later. The rows are the surface's block; a key decided on the
prompt box or a sub-agent's request leaves out the rows that change on their own, such as the
spinner and tips, and no key is gated on such rows at the foot of a block, such as a usage row, so
the Agent's own animation does not refuse it.

- A step whose key went in waits for its effect: the next screen must show it, such as the draft
  holding the pasted text or the dialog gone. A screen that shows another state ends the intent
  as `state-changed`, before any later key.
- A refused gate is read before a retry: a person's input ends the intent as `person-typed`; a
  changed screen is read again and decided again, a bounded number of times.
- What a person types shows on the screen before the next key is decided, so the runner usually
  finds only a changed screen. When a Client's typing, paste or send reached the terminal while
  the intent ran, a stop for a changed screen, a draft or a missing effect is named
  `person-typed`; a screen no recognizer reads still ends it as `unknown-screen`.
- One intent runs on a terminal at a time; a second one answers `busy` without a key, because
  two scripts would each gate on a screen the other is changing.
- The runner never waits longer than a few seconds on one step, and the whole intent is bounded by
  its steps.

## Surface streams

A conversation view draws what the Agent shows as cards from the Panel Agent `interface` stream:
the surface the screen reads as now, with each option the Agent draws, in order, and the words an
intent names. A recognizer that knows what an option does says so, and marks each option that
writes the Agent's own settings; a Client words the rest by their labels.

- **Only while a stream is open.** A stream holds the terminal its Presentation shows, located
  again at most once a second. The screen sampler reads a held terminal every turn, reads its
  screen into a surface only when the frame changed, and drops the reading with the last stream
  that holds the terminal, whether that stream closed or its connection ended.
- **Only to Clients that ask for it.** A Client whose handshake answer does not list
  `agent-interface-surface` is answered `unavailable`.
- **Nothing logged.** A surface carries words from the Agent's screen, which is conversation
  content: it stays in memory, reaches only the connection that holds the stream, and no
  diagnostic names it.
- **Unknown hands over.** A screen no surface matches whole, or one with words longer than an
  intent names, reads `unknown`, and the Client gives the person the terminal itself. `pending`
  stands until the first reading, and again whenever the sampler has not read the terminal for a
  few seconds; `absent` says that no Agent runs there or that the Server reads none of its
  screens.

## Recognizers and versions

Surfaces are data in `resources/agent-interface/`, one file per Agent, compiled into the Server
and never read from a local override or a download. Each surface describes one block of the
screen exactly as the Agent draws it; the file's header says how a surface is matched. A surface
names the Agent versions it is used for.

A narrow screen is read by the same whole match. Where the Agent cuts a row at the screen's right
edge, the row must hold its known text cut at that width, and where it wraps a text, the known text
with line breaks in place of spaces. A row that names the key of an intent is never read cut: when
the edge takes the key, the surface reads `unknown`. The words a person sees are joined again by
the Agent's own wrapping, so a label reads the same at every width.

The Server takes the version from the run's own files, as [below](#antigravity-cli) for agy, and
never from the screen. Only surfaces whose range holds a known version are read. A version no file
tells is unknown and is read only by surfaces whose range has no upper bound; the whole-match rule
keeps a changed screen from matching an old surface. A new Agent version gets its scripts only
after a compatibility check:

1. Record each surface at 48, 80, 120 and 200 columns in both render modes, replace every
   personal detail and conversation text with made-up text, and add the screens as fixtures beside
   the module's tests.
2. If a surface still matches, nothing changes. If it changed, close the old surface's range
   with `before` and add the new drawing with `from`; while the version is unknown, only the
   newest drawing of a surface is read.
3. Run the module's tests, which check every fixture reads as the surface it shows and that each
   script types exactly its keys and nothing on a screen that does not hold. Then try each intent
   on the real Agent with a development build's hidden helper,
   `--agent-interface <terminal-id> '<intent JSON>'`, which prints the Server's answer, and watch
   each surface with `--agent-interface <terminal-id> watch`, which prints what the terminal's
   `interface` stream reads for half a minute, or `watch-conversation` for its `conversation`
   stream and `watch-subagent:<id>` for that of a subagent; no release accepts them.

## Antigravity CLI

Measured on agy 1.5.32 under Windows:

- Every run writes a log of its own as it starts, in `~/.gemini/antigravity-cli/log`, and names its
  process id and its version in the first lines. The Server opens only the logs made as the run
  started, reads the first 4 KiB of each, and keeps nothing but the version: that of the one log
  that names the run's process. With no such log, or several, the version is unknown. So it is for
  a run started with another home or `--log-file`, or on another machine.
- A digit in a confirmation or a question chooses that option and submits it, whichever is
  marked. Choosing the option that writes an answer opens a `Your answer:` field in the question.
- That field shows three rows and scrolls without a sign of it, so of a longer answer it shows
  the end: `write-in` presses Enter once the field shows the end of its text. In a window too low
  for the question with its field open, agy draws only part of the two, so there `write-in` ends
  as `unsupported` before its first key.
- Questions asked together are one form, shown one at a time. An answer goes on to the next
  question, and the last one submits the form; Esc skips only the question shown. An option chosen
  before carries `✓ ` when a person goes back to its question.
- agy wraps a text at a space, which the break drops, or after a hyphen, which stays. A word longer
  than the row starts a row of its own and breaks where that row ends.
- Esc while a turn works interrupts it and prints `⎿  Interrupted · …`. Esc on an idle prompt box
  starts a rewind instead, so a stop waits for a working turn whose hint names the cancel key and
  no dialog on the screen.
- When a stopped turn's request ends, agy's runtime may print a log line,
  `<date> <time> Error context canceled by user`, where the cursor stands, often into the prompt
  box, and agy never erases it: it draws a row again only as far as its own text reached, so the
  line can stand after the box's text, or partly under text agy drew later. A cancelled
  compaction leaves the same line. While the notice of either stands above the box, the box reads
  without that line, and a box holding nothing else reads empty only with the cursor where text
  would start.
- The prompt box grows to about half the window. A taller draft scrolls in it: the box then starts
  with `↑ N more lines`, counts with it the rows above those shown, and Enter still sends the whole
  text. `send` presses Enter once the rows shown are the end of its message and there are as many
  rows as the message takes.
- A paste of 16 lines or more, or with a line of more than 1,000 characters, shows in the prompt
  box as one mark with its size, `[Pasted text #N +M lines]` or `[Pasted text #N M chars]`, which
  leaves out line breaks at its end. Enter sends the whole text. `send` takes a mark for its
  message when the size is that of the message. The `Your answer:` field shows every paste as it
  is.
- Enter while a turn works queues the message as `▸ text (alt+m to send immediately)`; Alt+M
  sends a queued message into the running turn as `⎿  Sending to agent...`.
- A sub-agent's request for approval names its approve key; Ctrl+K approves it. No key there
  refuses it, so `deny` opens the sub-agent's page with the manage key the request names, Alt+J,
  presses the digit of `No, deny` while the page asks about the same call, and goes back with Esc.
- The request wraps a long call and keeps the call's own line breaks. The page cuts each line at
  the edge instead, so the two match line by line up to each cut. agy sometimes draws a command
  without its text, as `RunCommand()`: no one can tell what it would run, so `approve` and `deny`
  refuse it as `unsupported`.
- A sub-agent's page longer than the window shows only its first rows, and its arrow keys do not
  scroll it. A request below them cannot be read, so `deny` ends as `unknown-screen` with the page
  open, and the person answers in the terminal.
- Under `toolPermission: strict`, file writes ask too, and a command dialog has two options;
  otherwise a command dialog has four, and the third writes the setting that allows the command
  from then on.
- A turn is over while a command it started still runs in the background. agy then draws no
  spinner, gives the command a row under the prompt box, counts it in the footer as `1 task(s)`,
  and takes every key and command as on any idle prompt box, so the surface is not `busy` and no
  intent waits. A sub-agent at work has a row there too, which a mode switch heeds.
- agy draws every key hint from the person's keybindings.
- In some sessions agy draws a usage row, `Ctx: …`, under the footer of every surface, and its
  numbers move on their own.
- A message that starts with `/` opens the command menu instead of sending text, so `send`
  refuses one as `unsupported`.
- Shift+Tab goes from the default mode to `accept-edits`, `auto` where the account has it, `plan`
  and back, while a turn runs too. The footer names every mode but the default one, before the
  model, and leaves both out where the row has no room; the hint in an empty prompt box then still
  names the mode until something is typed. `mode` presses the key until the wanted mode shows, and
  reads the mode after every press. When the modes come round without it, agy is back in the mode
  it began in and the intent ends as `unsupported`; one stopped on the way leaves agy in the mode
  it then shows, which its surface tells.
- agy may apply each mode the key passes to work already under way. While the agent or a sub-agent
  works, a switch whose way passes a mode in which agy asks less than in both the present and the
  wanted one, such as from the default mode to `plan`, ends as `turn-running` before any key. A
  switch under way goes on to the wanted mode even when a turn begins.
- agy's text for that key is fixed, so it does not prove a person's binding. `mode` presses the
  key only for a run whose log this machine holds, and only while
  `~/.gemini/antigravity-cli/keybindings.json` is absent, or gives Shift+Tab to `cli.cycle_mode`
  alone and was last written before the run began, because agy reads it only as it starts.
  Otherwise the intent is `unsupported` before any key.
- `compact` pastes `/compact` into an idle, empty prompt box, which opens the command menu with
  `/compact` marked, and presses Enter only while the menu still marks it. agy then shows
  `Compacting conversation…` with the cancel key in its footer, and `stop` cancels the compaction
  as it cancels a turn. While a turn runs, `compact` ends as `turn-running`.
- `/model` opens agy's list of models under the prompt box, beside a running turn and waiting
  messages too. `open-models` opens it the way `compact` runs its command, the surface of the
  prompt box then carries it as `models`, and `close-models` closes it with the key it names. The
  list takes every key while it is open, so every other intent ends as `state-changed` until
  then. A list narrowed by a search reads `unknown`.
- A window too low for every model shows those around the marked one and counts them, which the
  surface tells as `more`; only the models shown can be chosen. The thinking efforts of the
  marked model take rows of their own under the list, and in a window too low for them they push
  the key hints off the screen. There `choose-model` ends as `unsupported` before its first arrow
  key.
- `choose-model` moves the mark one row at a time to the model and, where an effort is asked for,
  along its efforts, each key only once the list shows what the last one did. It presses Enter
  only on the model and the effort asked for, and is confirmed once agy's footer names them.
- agy saves every model chosen in its list as the one it starts with, in its own `settings.json`
  and also when it was started with another settings file, so the list is marked as writing the
  Agent's settings.
- `new-conversation` and `resume` run `/clear` and `/resume <id>` the way `compact` runs its
  command; a command with its argument opens no menu. They end as `turn-running` while a turn
  runs, a message waits or a sub-agent works, and not because of a command in the background,
  which goes on in the conversation that is left.
- The screen does not tell which conversation agy has open, and agy answers an ID it does not
  know with a line in the conversation. So these two read, at every screen, whose presence lock
  the run holds, and are confirmed once that is the conversation asked for, or another one than
  before. Where that cannot be told, as for a run on another machine, they end as `unsupported`
  before any key, and `resume` of the open conversation ends as `state-changed`.
- `open-conversations` runs `/resume`, which opens agy's own list of earlier conversations, and
  is confirmed once the list shows. It refuses beside work like `resume`, and need not know which
  conversation is open. Nothing of the list is read but that it is open: the surface reads
  `unknown`, and the person picks a conversation or leaves the list in the terminal.
- A conversation `/clear` opened has no record until its first message.
