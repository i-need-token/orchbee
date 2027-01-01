# Agent interface actions

The conversation view lets a person act on an Agent through the Agent's own interface: send a
message, stop a turn, answer a question, choose an option of a confirmation, approve or refuse a
sub-agent's request, compact the conversation, switch the Agent's mode or its model, start a new
conversation or go back to an earlier one, run any of its commands and use the page one opens, stop
a background task, review a file and open the Agent again once it exited. It also starts an Agent with what a person chose for
the run and hands it the person's first message, and it asks an Agent what it offers before a run:
its models, its commands and its earlier conversations. The Server carries out each such intent by
typing the Agent's own keys into its terminal, and reads what the Agent shows into surfaces the view
draws as cards. This reference owns the rules of that typing and reading: when a key may go in, how
a screen is read, and what an answer means. The rules are the module `agent_interface`, which is
pure; `local_terminal_service/agent_interface.rs` reads screens through the screen sampler and
types through the Worker. The [Workbench contract](../../../schemas/workbench/README.md) owns the
`interface-act` request, the `interface` stream, the start choices and first message, the Agent
lookups and their answers, and the Terminal Host's
[runtime model](../../terminal-host/docs/runtime-model.md#screen-gated-input) owns the region
gate each key passes.

An Agent on another machine is served as one on this computer is. What only its machine can tell, that
machine tells: its `orchbee-files` reads the Agent's own files and asks the system about its processes,
by the same readers in [`orchbee-agent-records`](../../../crates/agent-records/README.md) that the
Server runs for this computer, and its Worker reads the screen, types the keys and runs `agy models`.
A machine without an `orchbee-files` of the Server's build tells nothing of its Agents, and a Client
then shows their terminals alone. The same holds for a Session of 0.1.0-beta.38 or older, whose Server
does not list `agent-conversation-machines`: it reads only the Agents of its own computer.

## What it never does

- **No key without a person.** A key is typed only for an intent a person chose, and only that
  intent's keys: one key from the Host's table, some of them several times in one input, or one
  paste of the person's own text. A first
  message's keys are those of the Send that started the Agent. The
  [routine confirmations](agent-confirmation.md) the Server answers by itself are a separate rule
  set and still type only Enter. The one exception is the survey agy shows by itself, since the
  owner's rule is not to rate by default: while a conversation view shows the terminal, the Server
  leaves it unanswered with an Esc, once for each survey, on no other screen and while no turn runs.
- **No key on a screen it cannot read, but for one a person asked for.** A screen no recognizer
  reads whole takes no key, and an intent that meets one for longer than agy is at times read
  between two drawings answers `unknown-screen`, as does one whose reads fail for a whole step: that
  the Agent exited is told only by a read that finds its process gone. Only a person who closes what
  stands there, or stops the turn, sends one Esc into it, gated on every row: `close-page` unless a
  row says `esc to cancel`, since the Esc would stop the turn, or belongs to a sub-agent's request,
  which hides the row that would say so, and `stop` only where a row says so. The person's
  [Ctrl+C](#the-persons-ctrlc), and the key that takes it back, go in there too.
- **Nothing sent twice.** The key that settles an intent, such as the Enter that sends a message,
  goes in again only where the screen shows that the Agent did not take it: the prompt box still
  holds the whole text, and no person typed since. Where the effect does not show and that is not
  certain either, the answer is `unknown`.
- **No text of a person lost.** A draft in the prompt box makes room for what the person sends from
  the conversation view: it is read back whole, row by row where it is taller than the box, taken out
  and returned in `displacedTexts`, as are the waiting messages a stop or a `take-back` puts back into
  the box. A paste the box shows only as a mark is told by the one of the Client's `knownTexts` whose
  size the mark gives; where none does, the intent refuses as `draft-present` with the text still in
  the box. Only `clear-input` empties a box without reading it, which the person asked for. The texts
  go to the connection that sent the intent alone, and the Server keeps none of them.
- **No change to the Agent.** It adds no launch argument but the choices a person made for that
  one run, writes no Agent setting and changes no keybinding. Each key is the one the Agent's own
  hint names, so a person's bindings are followed; where no hint names a key, as for agy's modes,
  the Agent's own files must show what it does. An option that writes the Agent's settings is
  offered as the Agent shows it, but tests never choose one.

## Keys and gates

An intent is a script that decides one key at a time. Before each key the runner reads a fresh frame
of the whole screen, confirms the Agent process is the one the intent began with, reads the screen
into a surface, and decides from that surface alone what is next on the way: leave a page, close a
menu, take a draft out, paste, press Enter. So a script goes on from whatever it finds, and an effect
that shows late, or a screen another client changed, needs no case of its own. The key goes to the
Host with a region gate: the Host types it only while the rows the key was decided on still hash to
what the runner read, in the same geometry and frame generation, for the same process, with no key
typed by a person since the intent began and none in the last moments before it. The rows are the
surface's block; a key decided on the prompt box or a sub-agent's request leaves out the rows that
change on their own, such as the spinner and tips, and no key is gated on such rows at the foot of a
block, so the Agent's own animation does not refuse it.

- A key that went in is given time to show its effect. One whose effect never shows counts as lost,
  and the script decides anew on the screen as it is.
- A key the Host refuses is decided again on the next screen for as long as its step has time.
- A terminal that an update had to leave on an older Orchbee takes no key this way: there an intent
  ends as `terminal-too-old`, with nothing typed.
- A person who types in the terminal has the terminal: the runner waits for them to pause, reads what
  they left and goes on where the intent still stands. Where their typing changed what the person in
  the conversation view decided on, the intent ends as `person-typed`.
- One intent runs on a terminal at a time, because two scripts would each gate on a screen the other
  is changing. Another one waits a few seconds for it and only then answers `busy`.
- One step waits a few seconds at most, and each kind of key goes in a bounded number of times.
- An Agent on another machine is acted on in the same way. Its Worker takes all steps of a read in one
  request, beside the sampler. What a script needs of the Agent's own files that machine's
  `orchbee-files` reads, and the script waits for it up to two seconds each time. A machine that has
  not said by then counts as files that do not tell.

## The person's Ctrl+C

A person's Ctrl+C in a conversation view goes into the terminal as that key, whatever the screen
shows, and the Agent does with it what it always does. `control-c` is no script: it is done once
the key went in. At agy the key passes the region gate like every other one, since the Host takes a
key past it for the person typing there, and then holds back for three seconds whatever they do next
in the conversation.

- **Only two in a row end the Agent.** One that stops nothing has the next one end agy, however much
  later that comes, until any other key goes in, but what the person goes on with in a conversation
  view may never reach agy. So the Client says with each one whether it comes `again`, right after
  the last with nothing else done there, and sends them in the order they were pressed. For one that
  does not, the Server first types a key that does nothing else, →, or Ctrl+End where a row of agy's
  names what → does, and the person's own once nothing stands any more. As soon as the person goes on
  with anything else, the Client has `disarm-exit` type that key alone, so that the terminal says
  nothing of it either.
- **What the next one does.** agy's footer says when the next one ends it, which the Server reads on
  any screen, one no recognizer reads among them. Where the footer does not show, or
  [leaves it out](#antigravity-cli), the Server's own keys tell: the next one ends agy once a Ctrl+C
  of the Server's met it at rest, until any other key goes in or a turn begins. The stream carries
  both as `exitArmed` to a Client that lists `agent-exit-hint`, and no Client guesses it. After the
  person typed in the terminal, or on a screen of which nobody has measured what a Ctrl+C does there,
  neither may tell. The stream claims nothing then, and a Ctrl+C that does not come `again` first
  takes back what may stand.
- **Its rows.** Either key is gated on the row that says so, else on the last two rows agy draws,
  which stand still while a turn works; on a screen no recognizer reads, on the last two rows that
  show anything.
- **Past the gate.** The person's key has to break what is stuck, so it goes in as a plain key where
  the gate cannot let it in, or has not for half a second: in a terminal on an older Orchbee, after
  the person typed there, while another intent holds the terminal, and where no screen reads. Where
  no footer tells what a Ctrl+C did at rest, agy draws nothing the gate could wait for, so the next
  one goes in so at once, as does the key that takes back. A Ctrl+C that may end agy without coming
  `again` never does: it is refused. Of another provider's Agent nothing is known, so each goes in as
  a plain key there.

## Surface streams

A conversation view draws what the Agent shows as cards from the Panel Agent `interface` stream:
the surface the screen reads as now, with each option the Agent draws, in order, and the words an
intent names. A recognizer that knows what an option does says so, and marks each option that
writes the Agent's own settings; a Client words the rest by their labels.

- **Only while a stream is open.** A stream holds the terminal its Presentation shows, located again
  at most once a second. The screen sampler reads a held terminal as often as
  [one that a Client shows](agent-report-model.md#periodic-windows-sampling-owner). It reads the
  screen into a surface only when the frame changed, and drops the reading with the last stream that
  holds the terminal, whether that stream closed or its connection ended.
- **Only to Clients that ask for it.** A Client whose handshake answer does not list
  `agent-interface` is answered `unavailable`.
- **Nothing logged.** A surface carries words from the Agent's screen, which is conversation
  content: it stays in memory, reaches only the connection that holds the stream, and no
  diagnostic names it.
- **An intent's own typing is no draft.** While an intent is under way in the terminal, the streams
  give the draft the prompt box held before it: what the box shows meanwhile may be a command or a
  message the script types, which a Client would otherwise take for words the person left there.
- **A side question's record.** For a Client that may follow the Agent's record, a stream
  that reads a side question also reads the Agent's own record of it:
  it locates the conversation the Agent has open at most once a second while the record does not
  hold the question the screen shows, and reads the record again only when its files change. The
  answer comes from that record alone, never from the screen, and goes no further than the stream.
- **An answer while it is written.** The Agent's record holds an answer only once it is whole. For a
  Client that may follow the record, and whose connection has a `conversation` stream of the
  Presentation open, a stream that reads a turn at work also looks for the answer in the files the
  Agent keeps as it writes, never on the screen, which wraps and cuts it. Where they cannot be read, or
  are laid out in a way the Server does not know, the reading goes without it. A reading carries the
  answer whole, so one of more than 16 KiB goes out at most four times a second.
- **The files of another machine.** That machine's `orchbee-files` looks at them for as long as a
  stream reads the terminal, and tells the Server each change by itself, of an answer being written
  only what it gained. The stream goes on with what was told last and never waits.
- **A screen that does not read is shown, not guessed at.** A screen no recognizer reads whole, or
  one with words longer than an intent names, reads `unknown`, with whether it shows a part of a
  sub-agent's request: no intent answers or closes that one, and a higher terminal may show it whole.
  A Client that lists `agent-screen-rows` is also given the rows the terminal shows and the Agent's
  release, so that a person sees what stands in the way and can report it; they go out whole, so at
  most four times a second. `pending` stands until the first reading, while the screen of an Agent is
  blank, as before it first draws, and again whenever the sampler has not read the terminal for a few
  seconds; `absent` says that no Agent runs there or that the Server reads none of its screens.
- **The person's status line goes along.** Such a Client is also given, beside each surface, the rows
  of the [status line](#antigravity-cli) a command of the person's prints there, with their colors.

## Agent starts

A start's `agentChoices` become options of the Agent's first command. For each choice the Server
knows every spelling of the option it replaces: it removes each configured launch argument that
spells it, with its value, and adds the chosen option after the configured arguments; a null choice
removes nothing. The choice holds for that run only, and a resume keeps it as one of the run's
[carried options](agent-session-resume.md#carried-options). agy reads its options with Go's flag
parser, so `-model` spells `--model` too, and a value follows a space or `=`:

| Choice           | agy's option          | Also removed                                             |
| ---------------- | --------------------- | -------------------------------------------------------- |
| `model`          | `--model <id>`        | `--effort`, since each id agy lists names its own effort |
| `mode`           | `--mode <mode>`       | the auto-approve flag Orchbee's launch setting adds      |
| `conversationId` | `--conversation <id>` | `-r`, `--resume`, `-c` and `--continue`                  |

agy refuses a model id that names an effort beside another `--effort`. Its `--mode` takes
`accept-edits`, `auto` and `plan`; the default mode its Shift+Tab cycle passes has no spelling, so
agy is offered no `default` choice, and a start without a chosen mode keeps what the configured
arguments and agy's settings give. None of these options is written to agy's `settings.json`.

A start's `agentMessage` waits in the Server's memory with its Presentation, and nowhere else: it is
never written, logged or sent anywhere but into the Agent's prompt box, and it is dropped once it is
typed, once it fails, and when the Agent exits, its Panel closes or the Server stops.

- **Watched without a view.** While a terminal holds a message, the Server reads its screen as for
  an open `interface` stream, whether a view is open or not, until the message settles.
- **Starting and waiting.** The message is `starting` until agy's main screen has stood idle, with
  no menu or sub-agent, for half a second, and `waiting` while the screen shows a surface that
  waits for a person, such as agy's trust prompt. A page with nothing to do on it, such as the one
  that stands while agy signs in by itself, and a screen the Server does not read count as one once
  they have stood for two seconds.
- **What stands in agy's place.** The start's command can run without agy for long, or ask the
  person something first, as a wrapper does that offers an update. While it does, the `starting`
  message carries `rows`, what the terminal shows, as soon as that has stood still for three
  seconds, and at every read once the command outlasted its
  [watch](agent-start-delivery.md#early-check). They go once agy shows. They are the rows a start
  that goes back to its draft carries, with those of an alternate screen too.
- **Past the colors.** The first page of agy's first run asks for the colors of its own screen,
  which no conversation view shows. Where it asks for nothing else, the Server presses its `Next` on
  the color agy marks, and the message stays `starting`. It does so once, or tries twice where no key
  went in, so that a person who comes back to the page stays on it. Every other page of the first
  run, such as the terms, waits for a person.
- **Typed as the Send's keys.** Then `send` runs the script of the `send` intent, and `draft` the
  same script without its Enter. No Client waits for a text to come back, so a draft already in the
  prompt box stays there and fails the message as `draft-present`.
  Every gate holds. What a person types there before agy showed its prompt box answers what the
  start's command or agy asks first, and the message goes in after it, once the Host's quiet time is
  over; so it does after the start's own line in cmd, which the Host types and counts as a person's
  input. Once agy showed its prompt box, or is gone again, what a person types there is their own
  work, and ends a message that has yet to go in as `person-typed`.
- **What a command answered.** What agy printed for a first message that was a command and opened
  nothing comes with the `delivered` start as its `answer`. It stays in memory beside the start, and
  goes nowhere but into the stream.
- **First on its terminal.** Until the message went in or failed, the terminal takes the intents
  that answer what the Agent asks, `trust`, `choose`, `answer`, `answer-many`, `write-in`, `skip`,
  `approve`, `deny` and `open-request`, and those that act on a page in the prompt box's place,
  `press-key`, `open-tab`, `fill-field` and `close-page`. `stop` stops the start: its message fails
  as `stopped`, unless its keys go in already, whose turn it then stops. The terminal answers every
  other intent `busy`, so no other message can overtake it.
- **Failed for good.** A start that fails gives its own reason, and an Agent that exits before the
  message went in gives `exited`, once its terminal has run no process of it for a second and a half
  and the start's command is over too, since one that updates agy starts it again. A script that
  stopped before its first key, or as `turn-running`, tries again on a later read, at most eight
  times in all, then fails as `state-changed`; any other stop of the `send` script gives its own
  reason, and one whose last key went in without its effect showing is `unsure`. Nothing types a
  failed message again; the Client offers it to the person.
- **Back to its draft.** A `send` start of an [Agent
  draft](../../../schemas/workbench/README.md#agent-drafts) that fails before its message went in,
  for its start's own reason, as `exited` or as `stopped`, ends its terminal and holds the draft
  again: from then on the stream answers the failed `start`, with no binding, and until then it
  reads as `starting`. After `not-found` and `exited` it carries `rows`, read from the screen once
  the shell stood idle again: the lines above the cursor's logical line where shell integration
  marks it as a prompt, else the whole screen, each time from after the last marked prompt line
  among them; an alternate screen gives no rows. The rows stay in memory beside the start, and the
  Server keeps at most the 64 latest ended starts.

## Opening an Agent again

An Agent that exits, by a command, an error or on its own, leaves the shell it ran in. `reopen` types
the line that runs the Agent it names again there, for a person who goes on with its conversation, so
the shell with what the person set up in it stays, and so does the terminal's place, whichever
machine runs it. It is the one intent that acts on no screen of the Agent's, and `unsupported` for an Agent the Server acts on
nowhere.

- **The line of a resume.** The provider's program with the option that opens the conversation, or
  without it in a new one, and the [carried options](agent-session-resume.md#carried-options) of the
  last run in that terminal, whose command line the Server keeps in memory once the run ended.
- **Only at a prompt.** The line goes in through the Host's prompt gate as a
  [resume's](agent-session-resume.md) does, so never beside text a person typed there, into another
  program, or into a shell whose prompt the Host does not mark. The Server tries for a few seconds,
  since what the Agent started may outlive it for a moment. `draft-present` says that something was
  typed at that prompt, which only the person can run or clear.
- **Typed once.** After the Host took the line nothing goes in again. The answer is `confirmed` once
  the Agent runs there, which it also is where the Agent ran already, and `no-effect` once the shell
  has waited for the next line for a few seconds with no Agent running.

## Agent lookups

A Panel's conversation view, and the page that starts a new one, asks an Agent what it offers with
the Workbench `workbench.agent-lookup` request. Each answer comes from the Agent itself or from its
own files, read only for that request, on the machine the request names. A lookup for another machine
connects it and starts its node where that is needed, as the start it looks ahead to would; what is
read from files comes from that machine's `orchbee-files`, which has ten seconds for it, and the
lookup is `unavailable` where the machine cannot be reached. Such an answer takes a while, so each
lookup waits on a thread of its own, and two that ask the same share one reading.

- **Start options.** agy's models come from `agy models`, which that machine's Worker runs through
  the shell a new terminal starts there, after its profile or startup files, so the person's own `agy`
  alias or function applies as when they type it, with the `--settings` values of the configured
  launch arguments before the subcommand, since they can name other models; no other configured
  argument goes with it. Each line is an id, a tab and a label. The family is the label without a last word in parentheses,
  such as ` (High)`, and the effort is that word; a custom model's effort is the end of its id after
  `:`, such as `:high`. An id the contract cannot carry is left out. The default model is the one
  the configured `--model` names, else the one `model` in agy's `settings.json` names, by id or
  label; none is marked when `agy` is the person's own alias or function, which may choose one of
  its own. A list holds for a minute for the same machine and settings, and a run that fails or takes
  more than 15 seconds answers no list. Nor is there one where agy's last log on that machine names a
  release from 1.5.17 to 1.5.32: any start of those could go on with a conversation that another agy
  works in. agy takes `model`, `mode` and `conversation`, and its modes are
  `accept-edits`, `auto` and `plan`.
- **Commands.** The commands built into an agy release are data compiled into the Server beside its
  surfaces: what the release's `/` menu lists in a home without a skill, workflow or plugin of a
  person's, by name only, since the menu shows no argument hint. A release takes the newest table
  from it or an earlier release, and one older than every table takes the oldest. The person's own are found where agy finds them: each skill folder's `SKILL.md` under
  `~/.gemini/config/skills` and `~/.agents/skills`, and under `.agents/skills`, `.agent/skills`,
  `_agents/skills` or `_agent/skills` of the folder and each parent up to its repository's root,
  the nearer one winning a name and `~/.gemini` winning over `~/.agents`; the skills of each
  enabled plugin under `~/.gemini/config/plugins`, as `plugin`; and the workflows, `*.md` under
  `~/.gemini/config/global_workflows`, `~/.gemini/config/workflows` and the folder's
  `.agents/workflows` and its three other spellings, as `user-command`. A file is read only up to
  the end of its front matter, at most 8 KiB, for its `name`, else the file's or folder's name, its
  `description` and its `argument-hint`; one with `disable-slash-command: true` is left out, and no
  body is read. An entry that `skills.json`, `plugins.json` or `workflows.json` names elsewhere is
  not followed, and where such a file exists the list is `partial`. The person's own commands are kept
  for a minute; where the machine does not tell them, the list has only the built-in commands and is
  `partial`.
- **Earlier conversations.** They are read for agy, Claude Code and Codex from the records each Agent
  keeps, for each request, and nothing keeps them; for another Agent the lookup is `unsupported`, as it
  is for a machine without an `orchbee-files` of this build. A list holds the conversations the Agent's own files place in
  the folder, the one a terminal runs now included, without a subagent's or one the Agent marks
  internal, newest first; each title follows the [conversation title](#conversation-titles) rule.
  Where one is open now is what the Session knows of its own terminals' runs on that machine, else, for
  agy on Windows, that another program holds its presence lock; macOS and Linux do not tell such a lock from
  one left behind, so there an agy outside Orchbee goes unmentioned.
  agy places a conversation by the last line of `~/.gemini/antigravity-cli/history.jsonl` that names
  it, else by `cache/last_conversations.json`, which names each folder's latest, and leaves out one
  that only its database places, one `cache/conversation_metadata.json` marks `is_internal`, and
  one with neither a transcript nor a title file, which is how agy keeps a conversation in which
  the person only ran commands; its last activity is that file's `last_modified_time` or, where that
  is earlier, when its transcript was written, as agy's start also changes the database of a run that
  was cut off, else when its title file was written. Of agy's 50 newest, a row also tells what was said last,
  as long as the encoded list stays under 240 KiB: from the last 256 KiB of its transcript, the start
  of the person's last message that is more than a slash command and of the last thing agy finished
  saying after it. Claude Code's are the transcripts in
  the folder's `projects` folder of each configuration directory it may use, whose first line names
  the folder; Codex's are the records under `~/.codex/sessions` whose `session_meta` names the
  folder, and since a record Codex compressed, as it does a week on, is not read, `more` is set
  while one exists. Each record is read only in bounded parts at its start and end, and at most 400
  records, the most recently written, are read for one list.

## Conversation titles

The Server publishes the title of the conversation an Agent holds in each terminal as the
Presentation's `conversationTitle` to every Client of the Session that reads it, as the
[Workbench schema](../../../schemas/workbench/README.md#projection) defines. A thread of the process
observer asks for the titles every 2 seconds, and at once where a Client that shows a conversation
finds its Agent in another one. The conversation's record is found as resume finds it, every 2 seconds
until there is one and every 10 seconds after, and only the lines it gained are read, at most 64 MiB
at a time. For an Agent on another machine that machine's `orchbee-files` does so for as long as the
Agent runs there and tells the Server each change, so the thread waits for no machine. A title stays
while its machine is out of reach, and for up to 10 seconds after it is back, until the Session has
seen the Agent there again; an Agent on a machine without an `orchbee-files` of this build has none.
The title is the one the Agent gave the conversation, else the first line of the person's first
message that is more than a slash command, such as `/compact` alone: Claude Code's last
`custom-title`, else its last `ai-title`, else its last `summary`, else the first message, else its
last `last-prompt`, where nothing Claude Code adds itself counts, a command it marks as one with
`<command-name>` included, with or without arguments, and a last prompt that repeats such a command
does not count either; Codex's last nonblank `thread_name` for the thread in
`~/.codex/session_index.jsonl`, else the first user message, past the instructions Codex puts first;
agy's `title` in `annotations/<id>.pbtxt`, else the first request of its transcript, or for a fork
of the transcript of the conversation it was forked from, without the `/plan` agy records before a
request it took in Plan mode. A message that starts with a path, such
as `/etc/hosts`, is no command. The Server keeps only the
title, in memory, and `orchbee-files` what it was read from, for a minute after the Server last asked;
neither logs it or writes it to a checkpoint, an Agent state record or a notification.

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

A window too low for what the Agent asks leaves out its first rows or its last ones. A dialog still
reads there as long as the rows shown prove that no option is missing: all of the options, where its
surface spells them out, or else the key hints below them. A question with more options than the
window has room for counts the others in a row of its own and reads as a page with a part of its
rows, which its keys turn like any other page's. It still asks, so nothing leaves it on the way
elsewhere. Its open field for an answer of one's own is the page's, which shows without the options,
since they take no key meanwhile, and names the key that goes back to them as one of its actions.

A page of the Agent's own that no surface names is read by the drawing they share instead: agy gives
every page a title, tabs, a field, rows with a mark and a row of key hints in the same places, so a
page a new release adds or changes still reads as rows and keys. Such a page never answers a request:
what a key does there is what the page itself says beside it, and a screen that breaks the shared
drawing, such as one drawn for another width a moment before, reads `unknown`.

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
   `interface` stream reads for half a minute, an answer being written among it, or
   `watch-conversation` for its `conversation` stream and `watch-subagent:<id>` for that of a
   subagent; no release accepts them.

## Antigravity CLI

Measured under Windows on agy 1.5.32, and on agy 1.6.1 or 1.6.2 where a point names it:

- Every run writes a log of its own as it starts, in `~/.gemini/antigravity-cli/log`, and names its
  process id and its version in the first lines. The Server opens only the logs made as the run
  started and reads the first 4 KiB of each for the version: that of the one log that names the
  run's process. The log's name is the second it is made in, so runs that start
  within one second, as when several terminals open again, write into one log, which may name only
  the last of them. For an intent the Server then asks the system which of the logs the run's
  process holds open. With no such log, or several, the version is unknown. So it is for a run
  started with another home or `--log-file`. The logs of a run on another machine are read there, by
  that machine's clock.
- agy 1.6.4 compacts before a request once the tokens its record names for the last answer, read and
  written together, are more than the model takes less the room for an answer: the longest answer of
  the model, 65,536 where its settings name none and never less than 40,000. A model that takes more,
  as its own `Gemini` ones do, or one whose settings do not say what it takes, is compacted at
  512,000. `compactsAt` carries that number. For a model a person added it comes from the run's log,
  whose lines `Resolving model` and `Custom model config override` name the model and both limits
  within a tenth of a second of the pick; of other makers' models that agy offers nothing tells it.
  `AGY_CLI_AUTO_COMPACT_OVERRIDE`, which moves it, does not show in the log, so a run with that
  variable compacts elsewhere than `compactsAt` says. The share agy itself shows, as in `ctx 8%`, is
  an estimate of its own and may differ.
- A digit in a confirmation or a question chooses that option and submits it, whichever is
  marked. Choosing the option that writes an answer opens a `Your answer:` field in the question.
- That field shows three rows and scrolls without a sign of it, so of a longer answer it shows
  the end: `write-in` presses Enter once the field shows the end of its text. In a window too low
  for the question with its field open, agy draws only part of the two, so there `write-in` ends
  as `unsupported` before its first key.
- The open field takes every key. Esc closes it and drops its text, and a second one skips the
  question. So each answer closes a field a person left open first, whose text the surface carries
  in `writing`; `write-in` goes on in one that is empty or holds exactly its text.
- Questions asked together are one form, shown one at a time. An answer goes on to the next
  question, and the last one submits the form; Esc skips only the question shown. An option chosen
  before carries `✓ ` when a person goes back to its question.
- agy wraps a text at a space, which the break drops, or after a hyphen, which stays. A word longer
  than the row starts a row of its own and breaks where that row ends.
- Esc while a turn works interrupts it and prints `⎿  Interrupted · …`, with a draft in the box too,
  which stays. With a menu open over the box it closes only the menu, and with a side question only
  that. Esc on an idle, empty prompt box starts a rewind instead, so a `stop` presses it only while
  the footer names it for cancelling, and is confirmed without a key where no turn runs. Beside a
  sub-agent's request agy draws no spinner, so under a status line of the person's nothing tells
  whether a turn runs: there Esc goes in once a draft is out of the way, and agy's word that another
  one starts a rewind says that none did.
- Esc while messages wait cancels the turn and puts all of them into the box, joined by line breaks.
  A draft that stood there is lost to it, so a `stop` first takes the draft out, and then the
  messages, and hands both back. In a dialog or a question, one that reads only as a page too, Esc
  cancels the turn as well, except in the dialog about a pending edit, which takes none: there a
  `stop` chooses its `No`.
- When a stopped turn's request ends, agy's runtime may print a log line,
  `<date> <time> Error context canceled by user`, where the cursor stands, often into the prompt
  box, and agy never erases it: it draws a row again only as far as its own text reached, so the
  line can stand after the box's text, or partly under text agy drew later. A cancelled
  compaction leaves the same line. While the notice of either stands above the box, the box reads
  without that line, and a box holding nothing else reads empty only with the cursor where text
  would start.
- A turn that an error ends leaves `⚠ <error>` above the box, wrapped at the screen's width, and under
  it `Error ID: <UUID>-<step>`. agy's record of the conversation holds neither that error nor that a
  person stopped a turn, which the row `⎿  Interrupted · …` says; the error uses up the number of a
  step there, so the record goes on with one step left out. The surface carries both as `ended`,
  while they are the last thing above the box.
- A turn that ends before agy asks its model leaves its error under a heading instead, drawn like
  agy's warnings and without a number: `⚠ Eligibility Check` over `⎿  Eligibility check failed: …`,
  where agy cannot ask whether the account may use it. agy 1.6.4 says so as it starts, before anyone
  sent anything, and then for each message in the very frame that takes it out of the prompt box, never
  at work on it. `ended` carries it with no `step`. Only this heading tells of a turn: `⚠ Warning` and
  the others may stand there while nothing failed. agy's record holds nothing of such a message, so the
  Client shows one that went from it with the error. One typed in agy itself shows only there.
- What agy prints after `⎿` keeps the last cell of each row free. A word too long for a row starts one
  of its own, fills it, and is followed by a break.
- Ctrl+C interrupts a turn on the main screen, and one that waits for a permission. At rest, in a
  question, and on a page or list of agy's own even while a turn works under it, it interrupts
  nothing: until any other key goes in, however long that takes, the next one ends agy without a
  question, whatever runs in the background. This is measured on agy 1.6.4, but not for a sub-agent's
  page, the survey, the transcript mode and the view with the list of conversations. agy says so in
  the footer, as `press ctrl+c again to exit` before what stands at the footer's end, but nowhere
  while its list of models or of conversations, `/config` or the `?` shortcuts are open, or while a
  status line of the person's has the footer's place. An agy that ends so leaves the line that would
  resume its conversation, which reads as `pending` until the shell has the terminal again.
- An agy that opens a conversation again draws `⎿  Interrupted · …` below a last turn that the end of
  its earlier run cut off as well. The record tells that end no better: of a step under way it holds
  nothing after a crash, and `CANCELED` after its terminal closed, as after Esc in a call. Only an
  answer that Esc stopped has the error `context canceled by user`. The first message of each run has
  agy record a notice that a restart stopped all background tasks, so whoever shows the turn before
  that message, or a last turn older than the run, cannot say that a person stopped it.
- When the model's service is overloaded, out of quota or cannot be reached, agy 1.6.1 asks again,
  eight times at most, after a wait that grows to half a minute. The spinner then counts down,
  `Model unavailable (attempt 1/9), retrying in 3s...`, cut at the screen's right edge, which the
  surface carries as `retry`. The record holds each failure but the last, which ends the turn.
- The prompt box grows to about half the window. A taller draft scrolls in it: the box then starts
  with `↑ N more lines`, counts with it the rows above those shown, and Enter still sends the whole
  text. `send` presses Enter once the rows shown are the end of its message and there are as many
  rows as the message takes. ↑ scrolls the box once the cursor passes its first row, and the box then
  counts the rows below in the same way. So a script reads a person's draft from its end upwards, and
  never presses ↑ on the draft's first row, where the key would leave it.
- agy wraps a draft at a space, which stays at the end of its row, and a pasted tab shows as four
  spaces. A draft is read back by that rule from the box's width.
- A paste of 16 lines or more, fewer in a low window, or with a line of more than 1,000 characters,
  shows in the prompt box as one mark with its size, `[Pasted text #N +M lines]` or
  `[Pasted text #N M chars]`, which leaves out line breaks at its end. Enter sends the whole text.
  `send` takes a mark for its message when the size is that of the message. The `Your answer:` field
  shows every paste as it is.
- Enter while a turn works queues the message as `▸ text`, its first line only, and the last one
  names Alt+M, which sends all of them into the running turn as `⎿  Sending to agent...`. With a draft
  in the box Alt+M sends that too, so `send-now` first takes it out. ↑ in an empty box takes every
  waiting message back into it, which `take-back` presses.
- `!` typed into the empty prompt box, not pasted, has the box take a command for the person's shell
  in a message's place; a pasted `!command` is an ordinary message. The box's sign turns from `>` into
  `!`, which alone tells it: the footer's `activated bash mode · esc to cancel` gives way to a queue's
  hint and to a status line of the person's. So `send` types the `!` that its text starts with,
  pastes the rest and presses Enter, in Vim editing too, where every letter is text in this box.
  Backspace on the empty box goes back to messages. Esc would too, but stops a turn under way. A
  message in the box that starts with `!` reads, and comes back, with a space before it: a text that
  does is a message for `send` too.
- agy runs such a command at once, or first of all that waits once the turn is over. The conversation
  shows it as `● ! command` in bold, its mark yellow or blinking as long as it runs, and what it
  printed under it once it has ended. With a conversation open agy waits for it as at work; Esc ends
  that wait alone, and nothing in agy stops the command. Neither agy's record nor its model gets the
  command or its output, so `main` carries both in `shells`: the last 16 on the screen, the last
  16 KiB of each output, and how many lines are missing before those.
- A command that waits stands before the messages in the queue, without its sign, and is drawn like
  one. As long as one does, agy names no key that sends the queue into the turn, and while one runs
  Alt+M has no effect, though agy names it, so `send-now` is refused in both. ↑ takes all of it back
  into one box for a command, the messages too, so `take-back` and `stop` then return one text that
  starts with `!`, a line or more for each.
- A message that ends in the name of a file after `@`, or whose words stand for a command, opens a
  menu that takes the Enter: `send` closes the menu with Esc first. agy goes on to send exactly the
  text typed.
- agy shows what a key did only with a later frame, and later still while it works. An Enter that
  follows the one of a command before that answers the page the command opened, or leaves a line
  break in the box. So Enter goes in again only once agy has had the time to show the first, and a
  box with nothing but line breaks is emptied like a draft, of which nothing is handed back.
- As agy starts on Windows, it may take the end of the terminal's answer about a mode or the window's
  size for typing, so that its box holds `2$y` or `160t`. That is nobody's draft either.
- With `editorMode: vim` in agy's settings, measured on agy 1.6.2, the prompt box edits like Vim, and
  the footer starts with the mode, `-- INSERT --`, `-- VISUAL --` or `-- V-LINE --`. Normal mode has no
  such badge, so no screen tells it from the usual editing. It takes every key a script types there but
  Ctrl+End and Ctrl+U: where Ctrl+U changed nothing, `i` goes in first, and Backspace takes the letter
  out again where it went into the draft. In Insert mode Enter sends only with `vimInsertFirst`, so
  Ctrl+S goes in instead. Shift+Tab, Ctrl+R, Ctrl+K and Alt+J do nothing there, and Esc, once no menu
  or side question takes it, only leaves the mode, so Esc goes in before each of them. A script may
  leave the box in another mode than the person did. As long as a stream reads the terminal, the Server
  remembers that its box edits like Vim, and presses `i` at once.
- Where a status line of the person's hides that badge, a key the Insert mode swallows only shows no
  effect, and an Esc to be on the safe side could cancel a turn. So an `i` goes in first: one that
  shows proves the Insert mode, and Backspace takes it out again before Esc and the key itself.
- With `usageIndicators` in agy's settings the lower rule of the prompt box ends in the share of the
  context in use, as in `─── ctx 8% ──`. No recording shows how the footer gives a signed-in account's
  quota; a part of it that starts with a bar or with `resets` counts as one.
- A sub-agent's request for approval names its approve key; Ctrl+K approves it. No key there
  refuses it, so `deny` opens the sub-agent's page with the manage key the request names, Alt+J,
  presses the digit of `No, deny` while the page asks about the same call, and goes back with Esc.
- Esc on a page that asks about a call only puts its options away, and the request keeps waiting: the
  hint then names a key, `a`, that brings them back, and a second Esc leaves the page. So
  `close-page` leaves the request as it is, and an answer brings the options back first.
- The request wraps a long call and keeps the call's own line breaks. The page cuts each line at
  the edge instead, so the two match line by line up to each cut. agy sometimes draws a command
  without its text, as `RunCommand()`, as it does once the main turn was cancelled: no one can tell
  what it would run, so `approve` refuses it as `unsupported`. The page still shows the call, which
  `open-request` opens, and there it can be approved or denied.
- agy 1.6.2 draws a command in the request by itself, without its lines' indentation, and a file
  after `Read: ` or `Write: `; only an MCP call still follows a mark, and of that one the page shows
  only the tool's name. The surfaces of both give each as the tool with what it is to do in
  parentheses, and an answer may name the call as either gives it.
- The request waits on while the main turn goes on or was stopped, whose `Interrupted` row then
  stands below it, and agy gives it up by itself after a minute. A frame with such a request that no
  surface reads leaves the screen `unknown`, so that nobody misses it.
- A sub-agent's request higher than the window loses its last rows in agy's full screen, and with
  them its keys and the prompt box, and its first rows inline. The sub-agent's page then shows only
  its own first rows, and no key scrolls it while its options are up, below the last one. Neither is
  answered or read as a surface. agy draws both whole once the window is higher, so `deny` waits a
  moment for that on the page. Where it does not come, the script leaves a page it opened itself, and
  the intent ends as `unknown-screen` with the request still waiting.
- Under `toolPermission: strict`, file writes ask too, and a command dialog has two options;
  otherwise a command dialog has four, and the third writes the setting that allows the command
  from then on. A dialog has a title in a row of its own above a rule, its subject, a question,
  numbered options and hints, so one about something no surface names reads as `other`, with agy's
  own words for its options.
- agy says why it asks after `Reason:`: below a file that it is outside the workspace, and there it
  also offers to always allow such files; above what the dialog is about, the words of a hook of the
  person's that has it ask, the first two lines of them with the number of the others. The surface
  gives this as `reason`, apart from the subject an answer names. A sub-agent's request never says
  it.
- agy indents each line of a command it asks to run and draws what it wraps of one in the first
  column, so the subject holds the command's own lines. It cuts a command in a long row with `...`,
  sooner in a low window, and counts the last lines of a script it leaves out, for which the subject
  ends in a line of `…`.
- agy folds a long change to a file to the window's rows less twelve, and draws thirteen or more
  besides, so such a request is taller than the window at any height: inline its title is scrolled
  off, and in agy's full screen the row of keys is missing. It reads by its question and options.
- Of a request whose title is off the upper edge of a low window the rest looks like a page of agy's
  own. It reads as nothing, so that no one answers what they cannot read.
- A question that takes several options checks each with its digit and moves the mark there; Enter
  submits them. `answer-many` changes only the checks that differ from the ones asked for and
  presses Enter once they stand as asked. agy sends the checked options along with an answer in
  one's own words, so `write-in` unchecks them first.
- A page that asks before it goes on draws the question after the marked row or its title, as in
  `name [Delete? (y/n)]`, or in a row of its own under the marked one, and goes on naming its other
  keys in the hints, of which Enter may answer yes. Where the edge cuts the question, what the hints
  say of `y` stands for it. The surface gives such a page no actions, only the `ask` with its two keys, and what leaves
  the page answers no first. An answer names the choice it is about: where agy asks about another
  one by then, it ends as `state-changed`.
- F2 in the list of earlier conversations turns the marked row into a field that nothing on the
  screen tells from the row, so no surface offers that key.
- A turn is over while a command it started still runs in the background. agy then draws no
  spinner, gives the command a row under the prompt box, counts it in the footer as `1 task(s)`,
  and takes every key and command as on any idle prompt box, so the surface is not `busy` and no
  intent waits. A sub-agent at work has a row there too, which a mode switch heeds.
- The surface carries what the footer counts as `atWork`, since the record tells of a task or a
  sub-agent the person stopped only with the next message, or not at all. `1 task(s)` stands for a
  command, a daemon included, a repeating schedule or a timer; a sub-agent that waits for the person
  may be counted as `⚑ 1 needs you` alone. That counts the other conversations of the same agy that
  wait too, so it stands for a sub-agent only beside one's request. agy leaves these counts out
  first where the row has no room, so a footer with less than 48 free cells tells nothing, nor does
  a person's own status line in its place.
- agy draws every key hint from the person's keybindings.
- With a `statusLine` command in agy's settings, measured on agy 1.6.2, what the command prints stands
  at the foot of every screen in the place of agy's footer, or under it with `stack_with_default`, in
  as many rows as it prints, under as many blank ones as `padding` says. Nothing marks these rows,
  and they may look like any that agy draws. So a screen no surface reads with all its rows is read
  without the last one, the last two and so on, up to 24, and what is left out is the person's only
  where agy draws nothing more: under its footer, and under the key hints of a page, a dialog or a
  menu. In the footer's place under the prompt box the cursor tells that, which stands in the box
  while no page of agy's stands under it. A menu that completes a draft leaves it there too, so rows
  that look like one's, under a draft that may open one, leave the screen unread.
  In the footer's place these rows hide whether a turn runs beside a sub-agent's request,
  which then counts as if it did, the mode, but for the hint of the empty prompt box, and the model,
  but for the lines agy opens a conversation with, which follow every change as long as they show,
  and its answer to `/model`.
- That hint never names the default mode, and a switch beside a text shows nowhere. So the Server
  keeps the mode a terminal's screens or an intent told last, and the surface tells that one. It
  holds from one stream of the terminal to the next only while no key goes there between them that
  could change it. The first prompt box of an agy that starts carries the hint for any other mode, so
  where a stream read the terminal before it, a box without one is in the default mode. Where a person
  may have switched since without a sign, the surface tells no mode, and `mode` finds its way by what
  each press shows, once a draft in the box is taken out. The Server keeps the model the same way,
  which agy names at every change: also in its answer to `/effort` and as the current one of its list.
  Opening another conversation leaves agy at its model.
- A message that starts with `/` opens the command menu, so `send` runs one as `command` does. agy
  refuses a lone name it lacks, and takes any other line that names no command of its own for a
  message, such as a path or a comment in code.
- Behind a backslash at the end of the text, Enter begins another line in the backslash's place, for
  a shell command too. So `send` puts a blank behind it, which agy leaves out of the message.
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
  key only for a run whose log its machine holds, and only while
  `~/.gemini/antigravity-cli/keybindings.json` there is absent, or gives Shift+Tab to `cli.cycle_mode`
  alone and was last written before the run began, because agy reads it only as it starts.
  Otherwise the intent is `unsupported` before any key.
- `compact` runs `/compact`. agy shows `Compacting conversation…` with the cancel key in its footer,
  and `stop` cancels the compaction as it cancels a turn. While a turn runs, agy queues the command.
- `/model` opens agy's list of models under the prompt box, beside a running turn and waiting
  messages too. `open-models` opens it the way `compact` runs its command, the surface of the
  prompt box then carries it as `models`, and `close-models` closes it with the key it names. The
  list takes every key while it is open, so an intent that needs the prompt box closes it first. A
  list narrowed by a search is read only as one of agy's own pages.
- A window too low for every model shows those around the marked one and counts them, which the
  surface tells as `more`; only the models shown can be chosen. The thinking efforts of the
  marked model take rows of their own under the list, and in a window too low for them they push
  the key hints off the screen. There `choose-model` ends as `unsupported` before its first arrow
  key.
- `choose-model` moves the mark one row at a time to the model and, where an effort is asked for,
  along its efforts, each key only once the list shows what the last one did. It presses Enter
  only on the model and the effort asked for, and is confirmed once the list closed and agy names
  them, where the screen names a model at all.
- agy saves every model chosen in its list as the one it starts with, in its own `settings.json`
  and also when it was started with another settings file, so the list is marked as writing the
  Agent's settings.
- `new-conversation` and `resume` run `/clear` and `/resume <id>`. They end as `turn-running` while
  a turn runs, a message waits or a sub-agent works, and not because of a command in the
  background, which goes on in the conversation that is left.
- The screen does not tell which conversation agy has open, and agy answers an ID it does not
  know with a line in the conversation. So these two read, at every screen, whose presence lock
  the run holds, and are confirmed once that is the conversation asked for, or another one than
  before. Where that cannot be told, as while the run's machine does not say, they end as
  `unsupported` before any key, and `resume` of the open conversation ends as `state-changed`.
- Only the first agy that opens a conversation gets its presence lock. One that goes to a
  conversation another agy has open lets go of its own and holds none from then on, and says above
  its prompt box, until the next message, `⚠ Conversation already open`. So `resume` is also
  confirmed by those words, or, once another agy holds the lock of the conversation asked for and
  this run none, after a moment without them. The Server notes the run as in that conversation until
  it holds a lock again. `/fork` there gives it a conversation, and a lock, of its own.
- `open-conversations` runs `/resume`, which opens agy's own list of earlier conversations, and is
  confirmed once the list shows. It refuses beside work like `resume`, and need not know which
  conversation is open.
- That list deletes the open conversation too, and agy stays in it: it removes the conversation's
  database and folder, keeps its presence lock, and answers everything that goes into it with
  `⚠ Send Message Error` and `trajectory not found`, without a trace of the message. So where the
  run holds the lock of a conversation with neither of the two, a message or a command first begins
  another conversation as `new-conversation` does, but for a command that leaves the conversation or
  ends agy. `resume` of a deleted one ends as `no-effect` before any key.
- agy tells a moment after the prompt box let a message go that it could not send it. So `send` is
  confirmed once a turn runs or has the message wait, a side question shows, or nothing was printed
  for a moment, and ends as `not-delivered` where agy prints that error.
- agy's own commands open pages of its own, most of them in the prompt box's place, a few, such as
  `/changelog` and `/diff`, over the whole screen, and every one takes each key while it is open. The
  row that names a page's keys tells which of them act on the marked row, which leave and which only
  move the mark; the last kind a surface leaves out, since a Client moves among the rows by itself.
  The hint is left out or cut in a narrow window, and `/tasks` and `/hooks` name no key for leaving,
  where Esc leaves all the same.
- A page that asks for a yes to all it shows, such as the commands a plugin's hooks run, names it as
  `y / enter Install`, or as `y Install` from agy 1.6.4 on, which takes no Enter there. The key is the
  page's, what it asks about are its rows, and the tabs above take no key, so the surface leaves them
  out.
- A page's mark moves to a choice before its key goes in, and is read there first. Of several arrow
  keys sent at once agy takes one after another and draws the mark on every row it passes, so where
  the mark stands counts only at the choice, or once it has stopped. The choices an open one offers
  hold the mark until it closes, so a key on another choice closes it first, except what an open
  plugin offers, which the mark passes like any row. A page that shows only some of its rows shows
  the next ones by the keys its hint names or by the mark going past its last row; the search field
  of `/config` takes no paste and filters nothing here.
- Only the green of the bullet before a plugin on offer tells that it is installed, so its row's text
  begins with a check, as agy writes one before an MCP server that runs.
- agy draws an example in an empty field, faint, where a text would stand, and Ctrl+U does not take
  it away: `fill-field` pastes over what two of them left as it was. A list whose last row takes a
  path keeps its other rows and its tabs around that field, and none of them takes a key meanwhile.
- The settings of a plugin's MCP server are a `form`: every field in one page, which Ctrl+S submits.
  `fill-field` names the field by its label, moves the mark there and replaces what it holds. The
  marked field shows only the last row of a long value and any other only its beginning, so such a
  text is `cut`, and a Client neither takes it for the value nor sends it back. A low window shows the
  fields that fit without a sign of the others: the mark goes round to find one, and a submit with a
  field empty moves it to the first of those.
- agy says how the last act went beside a page's title, as in `Plugins (updating...)`, in another
  style than the title's own. The words are the page's `note`, so that the page keeps its name.
- A page that only says what agy is busy with, as `/projects` does while it switches, names no key,
  and an intent waits for the one after it.
- The two pages of agy's first run, its colors and its terms, end in a row of buttons, such as
  `[Previous]      [Done]`, and draw the one with the focus as `>  Done `. A button is a row of its
  own kind, which Enter presses whatever the hints say of the row that has the focus. A list above
  the buttons keeps the choice the focus left it on, with a `*` before it, so `press-key` leaves the
  list with Tab and not over its other choices. Under a list alone the focus never reaches `Next`:
  Enter on the marked choice goes on, and is what `press-key` presses for that button. Neither page
  names a key for closing it.
- A screen that shows nothing beside agy's logo is a page too where it names no key, as the ones of
  its sign-in may. Those after the choice of an account were never recorded, and read by what agy's
  program says there: the field under the label for the authorization code takes a value and Enter,
  and a sentence such as `Press Enter to retry or Esc to close.` names keys as the hints do.
- Esc on a page may first close what was opened last on it, clear a search or ask whether to drop
  what was typed. `close-page` presses the key for going back, each time only once the page shows
  what the last one did, until the prompt box shows, and stops before a page that asks something.
  In normal mode agy draws the box for a moment on the way from one page back to another, so after a
  page the box counts only once it stood for a few reads.
- Alt+[ opens agy's Agent View, measured on agy 1.6.2, with which `agentViewOnStart` in its settings
  starts it: the list of the conversations this agy has open, beside the current one from 110 columns
  on, above it in a narrower window, or by itself. agy draws the current conversation there as on a
  screen of that size, so it is read as one and gives the surface; the list by itself gives none.
- The keys may go to that list, where a paste goes nowhere and Enter opens another conversation. So a
  script closes the view before any other key. Alt+] goes from the list to the conversation, from
  there closes the view, and does nothing where none is open, while Esc could stop a turn. It is the
  key the list names. Where the list names none, the script takes agy's own, unless the
  `keybindings.json` the run began with gives that key something else to do; then the intent ends as
  `unsupported`.
- agy prints `Exited <command>` in the conversation when a page closes. What it prints for a command
  that opens nothing, such as `/copy`, stands only on the screen, under the command, and is the
  `answer` of the intent that ran it.
- `/agents` lists the sub-agents under the message that started them, and below them the agents to
  choose from. Its mark goes through groups, sub-agents and agents alike, however far in each stands;
  a sub-agent is a `nested` choice, and `k` ends a running one without asking. The page never scrolls,
  so in a window that ends within it the marked row and the keys are out of sight, and it reads as no
  surface. Enter on a sub-agent opens its own page, from which `press-key` with `back` returns.
- `/tasks` lists the commands in the background, and `k` there ends the marked one without asking.
  `stop-task` opens the page, marks the running one that has the same words, ends it and leaves.
- `/rewind` lists the person's messages, and Enter on one goes back to before it and undoes what agy's
  own tools changed in files since. The page closes first, and agy may still fail then, as it does for
  every message from before a `/fork`: it prints `Failed to rewind: …`. Once it went back the prompt box
  holds the message, so Enter on that page waits for one of the two.
- Esc on the empty box of an idle agy, pressed again while agy asks for that, opens another way back,
  which leaves files as they are and passes a `/fork`. In full mode it is the transcript mode: `r` marks
  the last message, `[` goes to the one before, and `r` on a marked one goes back to before it. Only the
  marked rows' background tells which one it is, and a key the mode does not know closes it and goes to
  the box. In normal mode it is the list of the messages, which begins below the last one. `go-back`
  goes there message by message, reads each before the next key, and takes only the one that has the
  same text and as many like it after it; where agy cuts the text, its place counts. A conversation view
  reads the transcript mode as the prompt box.
- Going back takes the undone steps out of the conversation's database at once, while their lines stay
  in its record, which tells of it only with the next message. So the Server reads where the database
  ends, and a view that opens in between, as after a restart, does not bring them back.
- A file agy wrote for the person shows as `N artifacts` above the box once the turn is over, and
  Ctrl+R opens the list of those that wait, where `y` approves the marked one and `n` rejects it. A
  message passes over those that wait: they no longer count above the box and stay on the list. agy
  submits what was decided once no file on the list waits, as a message of the person's that starts a
  turn. Where one does, Esc brings up the buttons `Submit` and `Dismiss`, and another Esc forgets
  what was decided. `review` marks every file it names and submits, and so does every way out of the
  list on which a person decided something.
- On agy 1.6.1, Ctrl+U deletes from the cursor back to the start of its line, and at the start of a
  line joins it to the line above; a line agy wraps over several rows goes at once, and so does a
  folded paste. Ctrl+End puts the cursor after the draft. Both work while a turn runs, and with the
  command menu open, which closes. A draft is taken out with them, as many presses in one input as it
  has lines.
- A conversation `/clear` opened has no record until its first message.
- In a folder it does not trust, agy asks `Do you trust the contents of this project?` before its
  first screen, with `Yes, I trust this folder`, which adds the folder to `trustedWorkspaces` in
  its `settings.json`, and `No, exit`, which ends agy. The options carry no digits: `trust` moves
  the mark with the arrow keys, each key only once the prompt shows what the last one did, presses
  Enter on the option of its label, and is confirmed once the prompt is gone.
- `command` pastes `/name`, and a space and its arguments where there are any, into the empty prompt
  box, closes the menu that opens and presses Enter, which runs exactly the text typed. A name agy
  does not know stays in the box as `Unknown command: /name` in the draft's place, so the script
  empties the box again and ends as `unknown-command`. A command runs beside a turn as agy takes it:
  most run at once, some are queued as a message is. `/exit` leaves no prompt box to show its effect,
  so it is confirmed once agy's screen is gone.
- On agy 1.6.1, `/btw` asks a side question, which agy answers in a conversation of its own beside
  the open one, while a turn runs too. It draws the question in a frame of `┃` rows above the prompt
  box, a sub-agent's request and any waiting message, then a spinner with `Enter/Esc to cancel`
  while it answers, and then the answer with hints that end in `Enter/Esc to dismiss`; an answer
  longer than twelve rows is cut until Tab expands it, and ←/→ go to earlier side questions. It
  draws none of it while a page or a list takes the prompt box's place, and draws it right on a
  question agy asks. A side question anywhere else on the screen, as beside a dialog or a question's
  open answer field, leaves the screen `unknown`. The spinner is framed, so it shows no turn at
  work.
- The prompt box takes messages, Ctrl+U and Shift+Tab beside a side question, which stays. Enter
  or Esc on an empty box closes it, and so does Esc while the box holds a draft, which stays, or
  while a turn runs, which goes on. So `close-side-question` presses Esc, gated on the question,
  and is confirmed once the side question is gone; a sub-agent's request beside it could take the
  key, so there it ends as `turn-running`. `stop` first closes a side question the same way.
- Above a question, the side question takes Enter and Esc, and the question the digits and arrow
  keys. So `answer` leaves it, gated on the question alone, while `skip` and `write-in` first close
  it, only where their own keys can follow, and `close-side-question` closes it there too.
- agy marks the side question's conversation internal and names the latest one in the annotation
  of the open conversation, `side_question_cascade_ids`, until the side question is closed; one
  asked before the first message starts the open conversation, which has no record until that
  message. The side question's record holds the question in a `USER_INPUT` step and the answer as
  Markdown in `PLANNER_RESPONSE` steps marked `DONE`, written as the screen shows the answer; the
  open conversation's record holds neither, so its later turns do not take them into account. An
  earlier side question shown with ←/→ has no answer the Server reads.
- agy adds a step to its transcript once the step is whole, and keeps each from its start in the
  conversation's SQLite database, `conversations/<id>.db`. There a row of the table `steps`, whose key
  is the step's number, holds an answer the model still writes with the type 15 and the status 8;
  its payload, a protocol buffer message, has the text so far in field 1 of field 20, written anew
  with each piece the model sends. The Server reads the last row from the database and its
  write-ahead log without opening it as SQLite does, so it takes no lock and leaves no file, and reads
  on in the log from where it stopped. An answer the person stops, or whose connection breaks, is in
  the transcript as far as it came, and agy's next try writes a step of its own.
