# Orchbee Files

`orchbee-files` serves the File Bar for one Worker generation: it lists, reads, watches and searches
files and runs Git for every Workspace of its Session on its machine. The Worker starts it when the
Server asks, and it then talks only to that Server, over the private OBFL link that
[`orchbee-files-protocol`](../../crates/files-protocol/README.md) defines. It accepts no Client
connection, reads no Orchbee setting and runs no command a Client names. Scope and containment are
checked here, against the Workspace roots only the Server sends; the Server relays File Bar records
without reading their paths. For the Server itself it does two things more, both from the records the
Agents of its machine keep there: it reads [the last answer of an Agent](#the-last-answer-of-an-agent)
and adds up [what the Agents used](#what-the-agents-used).

## Executable interface

The Worker starts the service and the Git it runs starts the relay helper, so this interface is a
contract between programs rather than a command.

| Fact            | Contract                                                                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invocation      | `--local-endpoint <endpoint>`: the absolute address of the one-shot endpoint the Server bound for this start                                         |
| Standard input  | The start's token, 64 lowercase hexadecimal digits and a line feed. It never appears among the arguments, which other processes of the user can read |
| Standard output | `ready` and a line feed once the Server admitted the hello; then, on macOS and Linux, each Git or rg group as it starts and once it settled          |
| Exit            | 0 after the Server's drain; `128 + signal` after `SIGTERM` or `SIGINT` on macOS and Linux; 1 for every other end, which the Server counts as a crash |

The service names this executable as `GIT_ASKPASS`, `SSH_ASKPASS` and, with `--git-editor <file>`,
`GIT_EDITOR`, together with `ORCHBEE_FILES_RELAY` and `ORCHBEE_FILES_RELAY_TOKEN`, only on the
commands of an operation that may prompt. Started with both variables and without
`--local-endpoint`, it is the relay helper: it asks that service's relay, prints the answer or waits
until the message file is done, and exits 0, or 1 when the prompt was cancelled or no window could
take the message file. It reads no data root and writes no log.

Every end cancels the open calls first and gives their operations three seconds to end their
children, so a Git or ripgrep process tree does not outlive the call that started it. A killed
process cannot, so the Worker ends the groups it reported and left running, as a
[group report](../../crates/local-runtime/README.md#retained-commands) does. A panic on
any thread ends the whole process instead of unwinding that thread, because a half-serving process
would leave Client streams open; the Server restarts it on the next demand.

## Scope and grants

A connection that may use the File Bar may also create terminals, so it can already run any command
as the person. These rules keep the service narrow and explicit and are no sandbox against such a
Client: its operations are a closed, typed set, none lets a Client add arguments to Git or rg, and
only Clients reach them, no CLI command, plugin or Agent, while the Worker gains no file or Git
authority.

They are the contract a Client builds on; no single declaration holds them.

- A path is in scope when it lies lexically inside its Workspace's root, spelled as the Workbench
  reported it or as the real location `fs.subscribe` reports; inside the working tree of a
  repository consented to in that Workspace, spelled as `scm.subscribe` names it, from the consent's
  answer until `repository.close` answers or the summary stops listing it; when it is the file an
  editor prompt of the Workspace names, from the prompt's arrival until it closes, where only a
  file whose real location lies in its repository's Git directory or common directory opens a
  prompt; or when it names a file the requesting connection opened. A Client builds its paths under the root `fs.subscribe`
  reported.
- `fs.grant` from a tree or a diff needs the path in scope already; a Save As destination, a
  terminal link the person followed, a tab that was restored or that another terminal's files opened,
  or the operating system's open may name any path, since the person chose it explicitly, and so may
  an image that an open Markdown file shows from its own folder. The owner decided on 2026-12-02 that
  following a terminal link grants the one file it opens, wherever on the machine it lies, as a pick
  in Quick Open does and as VS Code opens it, rather than refusing a file past the boundary: the
  terminal can already read it. The entry is read before the grant is recorded, so a grant that fails
  grants nothing, and a directory is refused; a Save As destination where nothing is yet is granted
  without an entry, and the save creates it. Since 2026-12-28 the look into a file whose terminal
  link the pointer rests on takes the same grant, by the owner's wish to see what is in a file before
  opening it; the Client reads what its card shows and gives the grant back.
- `fs.stat` with source `terminal-link` states the places a terminal file link may name, at most
  three in the order following it tries them, wherever they lie, and admits nothing. The owner
  decided on 2026-12-13 that a terminal shows a file link only once its file is known to exist, so
  that following one never ends at a missing path or a folder; the Client asks while the pointer
  rests on the link. Following the link grants the file it opens wherever it lies, so stating its
  places first tells the Client nothing that following it would not.
- An open picker session lists any directory; it grants nothing else. `picker.close`, ten minutes
  without a request or the connection's end closes it. The paths of a connection's last
  `fs.clipboard`, each in scope when it arrived, stay readable and copyable, and movable when cut,
  after the root moves, until the next `fs.clipboard` or the connection's end.
- Each successful grant of a file adds one grant, and each path of `fs.ungrant` releases one, so
  two tabs of one file release it independently; a set would let closing either tab cut off the
  other. Grants outlive their Workspace's close and end with their connection.
- Grants live in this process. After it restarts, which ends every subscription, a Client grants
  its open files again.
- `git.show` reads a repository the Workspace does not display only for a file the connection opened,
  so that a diff keeps its version once the terminal that showed the repository has closed. Nobody
  agreed to run what such a repository configures, so the blob reads as Git stores it: no textconv,
  no file system monitor, no fetch for a blob a partial clone lacks, and no submodule's change.
- Search reaches past the root only through what the person typed or picked, and only under
  `files-search`: a text search reads a folder outside the root that the person typed as an
  include, for that search alone; `fs.stat` with source `quick-open` states the one path typed in
  Quick Open wherever it lies and admits nothing more; and `fs.grant` from a Quick Open pick may
  name any path, as a terminal link may.
- Links inside are followed for reading, as VS Code follows them. A change also needs the real
  location it touches inside, and is `link-target-outside` otherwise.
- `fs.follow` under `agent-conversation-record` names the record an Agent keeps of a conversation a
  Client shows, wherever it lies: the Server relays it only for the record, or a file in the
  folder, that the connection's Panel Agent `conversation` stream names, and only while that stream
  stays open. While the follow is open, `fs.read` of its path reads the file for that connection in
  that Workspace; a read transfer opened that way serves no chunk once the last such follow ended.
  Nothing else admits a followed file: no write, listing, search or grant reaches it. The owner
  decided on 2026-12-16 that a conversation's content may reach the person's own clients only while
  a conversation view is open, and that Orchbee stores no copy of it, and on 2026-12-27 that a window
  may keep what it showed last in its own memory, within a bound.

## Saves

A save checks the SHA-256 of the content the Client read, at the cost of reading the file again,
where VS Code compares its modification time and size: Agents edit files under open editors, and VS
Code's rule silently overwrites a change that keeps the length or comes within one tick of that time.
It rewrites the file in place and without fsync, as VS Code does, since a new file in its place would
lose its hidden attribute, alternate data streams, ownership, hard links and the target of a link.

## Watching

Linux's `max_user_watches` bounds all of a person's programs together, so this process takes a part
of it, and past that part a root reports the changes of loaded folders alone. `fs.rewatch` starts
one Workspace's watching again, as after the person raised the limit, because restarting the process
would end other Workspaces' saves, searches and Git commands.

## Following a record

One thread reads each followed file's metadata every 250 milliseconds while any follow is open, and
ends with the last follow. An Agent appends to its record through a handle it may keep open, and
Windows updates a directory's entry of such a file late, so a directory watch would report the
growth late or never, while the file's own metadata is current; the cost is one metadata read per
followed file per period. A file that shrank, or another file in its place, starts a new `epoch`,
whose bytes a Client reads again from offset 0.

## The last answer of an Agent

The Server's ask names one Agent run by its processes and the folder it was sampled in, never a file.
[`orchbee-agent-records`](../../crates/agent-records/README.md) finds the record that run writes and
the last answer in it, and the answer goes back over the link without a copy or a log line here. An
Agent may show the end of its turn before its record holds it, so a turn that has not ended there is
read again for two seconds. The owner decided on 2026-12-22 that an Agent's last answer may go to
the Agent that started it, read only while that one asks for it and stored nowhere; which Agent that
is, the Server decides before it asks.

## What the files of the Agents say

For an Agent in a terminal here, the Server on another computer needs again and again what that
Agent's own files say, such as the conversation it has open, the record it writes, the answer it is
writing now, what its log tells of the run and the title of its conversation, for a save the session
each run of one Agent holds, and before a start there
the earlier conversations of a folder, the person's own commands and the model the settings name. Its ask holds one
[question](../../crates/agent-records/README.md) and never the path of a record. This process answers it at
once and then looks at the files by itself, telling the Server only when the answer changed, so that
nothing is asked over the network again and again. An ask lasts a minute at most and the Server
renews it while a Client still wants the answer, or while the Agent runs where the answer is the title,
which names its terminal everywhere. The sessions of runs are told once for each ask, since they
rest on what the Server saw of the runs by then. So a Server that went away costs one minute of looks, and without
an ask nothing here looks at an Agent's file. What was told last is kept only to
tell the next change from it, and never logged.

## What the Agents used

The Server asks for a report while a Client shows a usage page, and nothing here reads a record
before the first ask. [`orchbee-agent-records`](../../crates/agent-records/README.md#what-the-answers-used)
finds what each answer used; this service adds it up, prices it and keeps the sums.

**Nothing leaves the machine to learn a number, unless the person's own Agent asks for it.** Every
token and every limit comes from a file an Agent wrote here. The owner's condition (2026-12-23) is
that nobody may lose an account because Orchbee looked at a quota. Accounts were lost to programs
that used an Agent's sign-in outside of that Agent, and Google asks companion programs not to poll
even through its own command. So by itself this service asks no provider and starts no Agent, and it
never opens a file with credentials or Claude Code's `.claude.json`, which can hold an API key
beside its copy of the limits. A limit an Agent does not write down is therefore missing until that
Agent asks.

**While an Agent is open, its account is asked without a press once it had no news for five
minutes.** The owner's rule (2026-12-30) is the same for Claude Code, Codex and Antigravity. What an
Agent is told while it works is news, so there it takes no question; use on another device, a window
that started again and the limit of a single model show only by one. No Agent is asked while the
person has none of its kind open or no window of Orchbee in sight, and a question uses no tokens. A
Client with limits in sight keeps that rule (`WorkbenchLimitsWatch`), one account after the other on
each machine. The five minutes also run from when the Agent was opened, and nothing is asked within
two minutes of that or of the computer's waking up, since an Agent may then be renewing the sign-in
that both use, and Codex has no lock for that. An account that could not be told is tried again ever
later, one that is signed out only once there is news of it, and one that the person hid not at all.
With `agents.plan_limits_auto_refresh` off, only a press asks.

**An account is what the records say, not a folder.** Claude Code writes into a conversation whose
sign-in asks, and does so again at every turn, so one folder can hold two accounts and one account
can be signed in on several machines. Only a hash of that leaves the ledger, for the Clients to tell
accounts apart by; people read the name of the folder. Codex writes nothing of the kind, so there a
folder stands for an account.

**Claude Code hands its limits over.** No record of it holds them, so a terminal of Orchbee names it
a small plugin for that one process ([Worker](../orchbee-worker/README.md#claude-codes-limits)).
After an answer the plugin writes what the provider sent beside it into the data root's
`internal/limits/told/`, one file for each configuration folder and model: the share and the end of
each window, the time, the folder, the model, and the conversation, whose record says whose they
are. A Claude Code that runs elsewhere, or that an organization manages, hands over nothing.

**The week of a single model comes only with the answer to a question.** Nothing beside an answer of
Claude Code tells it. Once such a model was used after the last number, a Client's question for the
limits is answered with that allowance twice: with the number, and with the time of the use and no
number. So the Client shows what is known and has the account asked again, at work too, at most
every five minutes. Of an account that was never asked nobody knows that there is such a week.

**Antigravity hands its limits over through its status line.** It tells the command of that line
what it knows of them whenever its state changes, which Google recommends to companion programs
instead of asking again and again. The shells of Orchbee's terminals run a copy of this program as
`agy` ([Worker](../orchbee-worker/README.md#antigravitys-limits)). It starts the Antigravity on the
search path with settings for that one run (`--settings`), whose command is the copy again. On macOS
and Linux Antigravity then takes its place; on Windows it waits in the same console and ends with the
same exit code.

All else in the person's settings stays in force. A status line of their own gets the same input and
writes the line; where they have none, the command prints nothing and Antigravity's own line stays as
it is. Antigravity takes only the last settings that a run names. So where the person names some,
what these say goes with the joined status line into a copy for that run, which goes once its status
line ran. What a person changes by `/statusline` is written into their settings and counts at once,
so nothing more is handed over in that run.

Antigravity gets exactly the person's arguments, and hands nothing over, where:

- the run draws no status line: its input or output is no terminal, an option such as `--print` or
  `--help` stands there, or a command such as `agy usage`;
- `--gemini_dir` names another folder, with other settings and another account;
- its release is before 1.6.2 or not known: on Windows an earlier one opens a console window for each
  run of the command and fails over its quotes. The log of the last run names the release. Where
  there is none, as before the first start, Antigravity is asked by `--version`, for two seconds at
  most;
- the settings cannot be read, or name a command that means something else behind another one;
- they have it use a key of the Gemini API, which has no limits to tell. While an answer is written
  Antigravity runs the command three times a second, which on Windows takes about a fifth of one
  core, so no run is asked for in vain;
- on Windows the first `cmd` on the search path is not the system's own, since Antigravity gives the
  command to that one.

The command keeps the name of the plan, the rest of each window, the time it starts again and the
time that was news, in the same folder as above, one file for each folder of Antigravity. Nothing else it is told is kept,
such as the account's address or the title of the conversation. A window that stands still says its
last numbers again whenever it draws, and a new one begins with those Antigravity kept. So numbers
are news where none of the last 16 conversations said them before, and at the end of an answer, after
which Antigravity asks for them: it is idle then, and its conversation has other tokens than before.
The command ends well whatever happens, because Antigravity shows one that fails to the person.

**Without its plugin, Claude Code's share of a week is an estimate.** Its records name a limit only
once it is reached, with the time it starts again. The next weeks start on the same day and hour, so
the report lists the weeks that were used up. The Clients, which know what every machine used,
compare the cost of the present week at list prices with that of the last one the account used up.
They say nothing where that would mislead: more than 60 days after, when some of that week was
deleted before it was counted, when more than a tenth may belong to an account that nobody knows, or
once the account used more than it could then. Three such weeks in a row of one real account ended
within 5 % of each other.

**What an account may still use is known without the ledger.** A Client asks for that after every
turn of an Agent, so the answer comes from the ends of the records Codex wrote last, from what
Claude Code and Antigravity handed over, and from `limits-1`, a small file beside the ledger with
the names of the accounts and the last word about each allowance. Every finished look at all records
renews that file, and a report takes from it what was heard since. The later word counts, and Codex
repeats with every event what a thread was told last, so there a word is as old as the first time
its thread said it. An answer says how much was used when it began: beside many others, one that
took long ends last and says less than is known. So for ten minutes a lower share of the same window
does not count; in one account's records it had once taken back 35 points. A window that started
again since is left out: how much of it is used nobody said.

**An account keeps the name its plan was given last**, since not every word about a limit has one.
Codex records it with its numbers, Claude Code says it only in the answer to a question, and
Antigravity only to its status line. So Claude Code's plan has no name before its first question.

**A press has the Agent ask.** Claude Code, Codex and Antigravity each have a command that asks
their provider how much the account may still use, the limits of single models included. A person's
press runs it once, for the account the Agent is signed in to in that folder, and so does a Client's
own question, which says that nobody pressed. It is the person's own program, typed into their own
shell, so that it goes the way their Agent goes. No model is asked, so it uses nothing of the plan. Claude Code is
first asked how it is signed in, which it knows by itself, so a press where there is no plan to ask
about costs no request. That look and the one at the version take a shell each and most of the time,
so a folder that answered before is asked without them. Claude Code is asked over the channel by
which programs steer it, because its `/usage` reads every transcript of the last seven days (10 GB
and 14 s on the owner's computer, for an answer of 2 s), and in safe mode, so that none of the
person's hooks run. What it answers was said within the last minute. When its provider refuses or
cannot be reached, it hands out numbers of up to an hour ago without a word, which are told by the
missing rows of the provider and not taken for new ones. A folder of an Agent has one run at a time
and a minute between two, noted in `internal/usage/` for every Session of the root. A version of the
Agent whose short runs could lose the sign-in or go on with a conversation of the person's is not
asked, and a run that takes long is not stopped but finishes unseen. Its answer does not say whose
it is; where a folder has several accounts, the end of the week tells.

**Codex is asked as `codex app-server`**, which answers another program over its input: it begins no
thread, ends with its input, and drops an answer it has not given by then, so the input stays open
until the answer is there. Its greeting tells its version, so it is not run for that first.

**Behind a wrapper the program itself is asked, where that is what it takes.** A person's alias or
function of the name comes first, but one that adds an option of its own can end up with
`codex app-server --yolo` or `claude auth status --model x`, which the program refuses. So once a
wrapper's run ended by itself with a failure and without an answer, the program itself is run, past
the wrapper. A provider that wants to be left alone, no sign-in, no plan, an old version and a run
that took too long are no such failure, and nobody is asked twice for them. The account's note in
`internal/usage/` keeps the way that answered, so the next question takes a single run.

**Antigravity is asked in a folder of ours.** In the person's `~/.gemini` a question starts every
server they set up there for their Agent, those that are switched off too, and some stay behind. So
the run gets the person's settings, but works in a folder under the data root's `internal/limits/`,
which names no server and holds the log of the last run alone. Nobody is signed in there on a
computer that keeps the sign-in in `~/.gemini`, as over SSH and without a store for passwords, and a
later Antigravity may not know the option. The person's own folder is asked then, but where servers
or plugins are set up there only for a press: a Client's own question is refused as `person-only`,
and its window does not ask by itself again.

**The sums outlive the records.** Claude Code deletes a transcript after 30 days, so what an answer
added stays in the ledger, the file in the data root's `internal/usage/` that every Session of the
root shares; a default uninstall keeps it. It holds counts, times by five minutes for the last days
and by quarter of an hour before, the names of models, folders and records, when a limit was reached,
and a 64-bit key of each answer and account; no prompt, reply, title or command. A conversation's title is read
from the Agent's own files when a Client shows it, and is not kept.

**An answer counts once.** Agents write one answer on several lines and copy it into forks, side
questions and compacted conversations, and adding up every line gave more than four times the tokens
on real transcripts. So the ledger knows the keys of all the answers it counted.

**A price is an estimate at the maker's list price for the day of the answer**, also for people who
pay by subscription. It leaves out regions, batches and discounts, takes the provider's own number
where an Agent wrote one down, and leaves a model without a published price at no price instead of
guessing. The list is `src/usage/prices.tsv`, made by
`node apps/orchbee-files/scripts/update-usage-prices.mjs` from models.dev; prices the script cannot
find there, such as those of a faster service or from a later date, stand in the script with their
source. Run it again when a maker publishes a price, and before each release.

On the owner's computer it took 50 to 105 seconds with up to three threads to read 25 GiB of records
for the first time, the less of them the system had in its cache the longer. The readers take the
newest records first, so the page showed its first sum after one second. Opened again, it had the
known numbers after a quarter of a second and what was added since within one second.

## Git

- The person's configuration, fsmonitor and untracked cache apply, and their credential helpers run
  before any prompt of the relay.
- A Git that is killed can leave `index.lock` behind, so the repository's next change may fail as
  locked. A service that is killed can leave the objects of a merge's preview behind, in an
  `orchbee-merge-*` folder among the system's temporary files.
- A count of changed lines has a deadline of its own and bounds on what it reads, because it runs
  again after a status of a repository of any size. What passes a bound has no count, which is no
  error, and the list of changes never waits for one.
- A secret typed into a prompt lives in memory until it is written to the helper; that memory is not
  zeroed. On a remote machine the relay and ssh run there, with that machine's `SSH_AUTH_SOCK`,
  because machine connections set `ForwardAgent=no`.

## Local History

Local History keeps copies of the files the File Bar saves, as VS Code does, in the data root's
`internal/local-history/`, which every Session sharing the data root reads and changes under one
lock; a default uninstall keeps it, and without a data root nothing is recorded. The copies hold
whatever was saved, a `.env` file's secrets included.

- It records a save whose `fs.write` names a `history` reason and each `history.restore`. A rename
  or a move takes the history of each file it moves along and records the file at its new path. A
  file larger than 256 KiB records nothing.
- A file keeps VS Code's default 50 entries. A save of the same reason within ten seconds of the
  newest entry replaces it, unless `history.rename` named that entry. All files together keep at
  most 1 GiB, where VS Code caps nothing, and the oldest entries of any file go first.
- An entry is recorded after the operation that caused it answers, so a list asked at once may not
  show it yet. Recording never fails that operation; a failure is logged.
- `history.restore` writes the entry's bytes over its file after any File Bar write of that file
  ends, and records what it wrote as a restore.

## Windows Recycle Bin

On Windows the machine's trash is the Recycle Bin. This service moves an item there through the
shell's `IFileOperation` with its own adapter, the private `src/recycle_bin_native.rs`, which is its
one authored unsafe boundary, admitted by the
[Rust policy](../../docs/RUST.md#lint-policy-and-enforcement). The `trash` crate serves macOS and
Linux only: on Windows it asks the person whether to delete permanently an item the Recycle Bin
cannot take. A move names the entry below its folder's real location, as scope checked it, and
never resolves the entry itself, so a link or junction moves without what it names; a folder whose
real location has no drive path keeps the path as named.

- **Apartment.** Each move initializes COM on the calling thread as a single-threaded apartment
  with OLE1 DDE off, as `IFileOperation` requires, and an owner that cannot leave that thread
  uninitializes it once every COM object of the move is released, also after `S_FALSE`. A thread
  already in the multithreaded apartment is left as it was, and the move fails.
- **Path.** Only an absolute drive path below the root, without a `..` segment or a NUL, reaches
  `SHCreateItemFromParsingName`, as a NUL-terminated UTF-16 copy that outlives the call: the shell
  would parse a relative name against the Desktop, and a NUL would end the path at one of its
  folders. The shell refuses the verbatim `\?\` form, so a path past `MAX_PATH` also goes in plain
  form.
- **Flags.** `FOF_NO_UI` shows no progress, confirmation, error or elevation window;
  `FOFX_RECYCLEONDELETE` asks for recycling, as Windows 8 and later do; `FOF_NO_CONNECTED_ELEMENTS`
  moves the named item alone, never the files Windows connects to it, such as `page_files` beside
  `page.htm`; `FOFX_NOCOPYHOOKS` runs no shell extension copy hooks. `FOF_WANTNUKEWARNING` stays
  off, since even under `FOF_NO_UI` it asks whether to delete permanently an item that cannot be
  recycled. Electron's `shell.trashItem` also sets `FOFX_ADDUNDORECORD` and
  `FOFX_SHOWELEVATIONPROMPT`; a background service leaves no undo in Explorer and raises no UAC
  prompt, so an item that needs elevation fails.
- **Refusal.** The progress sink answers `E_ABORT` to a `PreDeleteItem` whose flags lack
  `TSF_DELETE_RECYCLE_IF_POSSIBLE`, the shell's announcement, before it begins, of a deletion it
  would make permanent, as on a volume without a Recycle Bin. Nothing is deleted, and the move is
  `trash-unavailable`, as Electron's `shell.trashItem` refuses it.
- **Outcome.** Success needs `PerformOperations` to succeed with no aborted operation, no failed
  `PostDeleteItem` and one that names the Recycle Bin's new item; a deletion without that item
  counts as a failure. Anything else is `trash-failed`.
- **Sink.** `#[implement]` makes the sink agile, so the shell may call it from any thread; its three
  reports are atomics, and the operation holds its own reference to it until it is released.

The adjacent safe tests run the real shell without moving anything into the Recycle Bin: its own
permanent deletion of a file and of a folder, refused with both kept (`trash-unavailable`); a file
another handle holds without delete sharing (`trash-failed`, kept); and a path with a NUL, which
never reaches it. A move into the Recycle Bin has no automated test, since every run would leave
items in the person's Recycle Bin. Native traces on Windows 11 moved a file, a folder, a junction
and links to a file and a folder without their targets, `page.htm` without its `page_files`, an
entry reached through a junction in its folder's path, five files from five threads at once, and a
path past `MAX_PATH`, which the shell reached through 8.3 short names. No trace covers a volume
without a Recycle Bin, which needs a removable or network volume, or a long path on a volume
without 8.3 short names.

## ripgrep

Every cohort carries rg beside this executable, as `rg` (`rg.exe` on Windows), with the notices of
everything compiled into it in `licenses/ripgrep-notices.txt`. [`ripgrep.json`](ripgrep.json)
pins, by SHA-256, the `@vscode/ripgrep-universal` archive, the program in it for each release
platform and the notices, and staging runs [`scripts/ripgrep.mjs`](../../scripts/ripgrep.mjs),
which refuses any other bytes.
The pinned programs are ripgrep 15.0.0 with PCRE2 10.46 and its just-in-time compiler; the Linux
ones are static musl builds that allocate with jemalloc. `rg --version` names PCRE2 10.45 because
the bindings of `pcre2-sys` 0.2.10 still carry that number, while the library compiled in is the
10.46 source the crate bundles. Every program loads only system libraries. A new archive
regenerates the notices from that ripgrep's `Cargo.lock`, taking each crate it links on some
platform and the license files that crate ships, and changes the ripgrep entry of
[`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md#ripgrep) with them. The archive's own
license covers its npm wrapper alone, and VS Code's notices still name rg 13.0.0 without PCRE2, so
neither is evidence for rg's license.

The service runs only the file beside its executable, never an rg on `PATH`, and only while its
SHA-256 equals the digest the cohort's
[`file-bar.json`](../../crates/local-runtime/README.md#development-cohort-contract) declares;
otherwise every search answers `unavailable{search-binary}`. Staging declares the pinned program's
digest. The macOS release signs rg as it signs Orchbee's own programs, which changes its bytes, so
the signing declares the digest of the program it signed; packaging a release checks rg against the
pin on every other platform. Defender scans rg as it first starts, and SmartScreen does not apply to a child
process; the notarized macOS programs carry no `com.apple.security.cs.allow-jit`, so PCRE2 matches
there without its compiler.

## Search

Text search and Quick Open run rg with the arguments VS Code ef5ca45 builds for them. rg owns
traversal, ignore files and matching, as it does in VS Code; an in-process walker such as the
`ignore` or `grep-*` crates was rejected because it would find files VS Code does not.

- Parent ignore files are the one departure from those arguments. With `useIgnoreFiles` and
  without `useParentIgnoreFiles`, a folder below the top of its Git working tree drops
  `--no-ignore-parent` and `--no-require-git`, so the `.gitignore` files between the folder and the
  top apply, as Git applies them there, and none above the top does; VS Code applies none of them.
  Dropping only `--no-ignore-parent` was rejected: rg would then read every ancestor's
  `.gitignore` up to the filesystem root, a home directory's one for dotfiles included. The top is
  the nearest directory holding `.git`, a directory or a linked worktree's file, found when each rg
  starts.
- rg's globs match more than VS Code's (`**.js` matches at any depth), so every file rg reports is
  matched again against the request's includes and excludes with VS Code's glob semantics, as VS
  Code's `TextSearchManager` does.

## Dependencies

Git is the program the person installed, with its configuration, hooks and credential helpers, so
neither `git2` nor `gix` is used, and the process runs on threads without `tokio`, both by the owner's
decision. `notify` comes without a debouncer, because events coalesce by VS Code's rules. `chardetng`
only guesses an encoding a Client asks about; opening a file follows VS Code's detection with guessing
off.

## Adding a service

A service joins in `src/operations.rs`: its state as a field of `Services`, its operations as arms of
`route`, and its share of each link event that ends state: a cancel, a lane's close, a connection's
loss, a scope change and the drain. Its own modules take the shared parts they use, such as
`Scopes`, `Helpers` or a `Subscriptions` registry, and never `operations`, which depends on them;
that keeps the module graph acyclic. A filesystem call that can hang runs through `Helpers::run`.

## Diagnostic log

The process writes to the [daily diagnostic log](../../crates/local-runtime/README.md#diagnostic-log)
with role `files`: `started` once the Server admitted it; `filesystem-timeout` with the `operation`
whose filesystem call passed its deadline; `git-timeout` with the `kind` of Git command that passed
its deadline; `git-spawn-failed` with that `kind` and the I/O `error` kind when Git could not start;
`git-relay-unavailable` once when the prompt relay could not start, after which Git operations run
without prompts; `rg-refused` once when the cohort's `file-bar.json` could not be read and once for
each state of the rg beside the executable that is not the program it declares, with the I/O
`error` kind when either could not be read; `rg-spawn-failed` with the I/O
`error` kind when the verified rg could not start; `history-not-recorded` with the `operation` whose
save, restore or move Local History could not record and the `error` (`busy`, `newer`, `not-found`
or the I/O kind); and one `exited` with `outcome` (`drained` with its `reason`, `idle` or `session`;
`signalled` with its `signal`; or `failed` with the `stage` it stopped at and the I/O `error` kind
that caused it, when one did).
