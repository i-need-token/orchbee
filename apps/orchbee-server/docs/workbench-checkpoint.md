# Workbench restart checkpoint

## Scope and ownership

`workbench_authority/checkpoint.rs` owns the private versioned projection of retained Workbench
configuration and its reconstruction into a fresh authority. The managed Sessions are its
storage/startup consumers. The domain
codec remains separate from filesystem admission, checkpoint publication and terminal relaunch.
Named-Session routing and the additional recovery owners remain separate obligations.

The checkpoint retains optional Project membership, Project labels, global local-directory paths,
Workspaces and their display order and [Areas](#areas-and-panel-contents), terminal contexts, ordered
Tabs, groups, pinned state, split structure and ratios, the content of each Panel and Presentation
labels. It also
retains Launch Profile definitions, the program a restart starts again for a terminal created with
[one of its own](#terminal-programs), and the allocation high-water counter, including deleted IDs.
All primary and child Presentations survive structurally but carry no terminal binding, launched program or launch failure.

It does not retain running processes, Session/Worker identities, controller grants, leases, Client
views/focus/zoom, request results, publication cursors, unfinished operations or terminal history.
Of Agent state it retains only per-Presentation Agent session references: a provider from a closed
table and that provider's native session id. Their recovery belongs to the corresponding runtime
owners. A checkpoint never authorizes replay of a terminal command or Git operation; resuming an
Agent types the provider's own resume command from the closed table and never replays retained
text.

## Model

| Operation              | Preconditions                                                                                                                                     | Result and invariant                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capture                | Committed graph is valid; every Directory and bound Presentation belongs to the supplied local Worker.                                            | One bounded checkpoint of the last committed state, a retired authority's included; the source is unchanged; process bindings and Worker identities are removed.  |
| Decode                 | Strict version 6, 5, 4, 3, 2 or 1 document (version 1 for its step), bounded bytes, normalized navigation, valid graph, counters and directories. | Complete retained configuration or a typed rejection; never partial or empty fallback.                                                                            |
| Reconstruct            | Caller supplies a fresh boot Session identity and its admitted local Worker.                                                                      | Retained structural IDs and local paths, fresh directory ownership, unbound Presentations, fresh profile Session prefixes, revision 0 and empty transient owners. |
| Allocate after restore | Restored high-water counter permits advancement.                                                                                                  | IDs remain above all previously allocated counters; exhaustion keeps the ordinary typed rejection.                                                                |

The caller owns freshness of the new Session identity. Profile IDs are `<sessionHex>:<counterHex>`:
the stored form retains only the counter, name and launch definition, and reconstruction uses
the new Session prefix. Old Session grants and profile IDs do not acquire authority over the new boot.
Names need not be unique; their existing ambiguous-selector semantics remain unchanged.

## Private format and validation

### Current normalized navigation

The writer writes `orchbee.workbench.checkpoint` with numeric `version: 2`, `version: 3` for
[Areas and Panel contents](#areas-and-panel-contents), `version: 4` for
[Web pages and browser profiles](#web-pages-and-browser-profiles), `version: 5` for
[Agent drafts](#agent-drafts), `version: 6` for the
[Page of ports and processes](#page-of-ports-and-processes), or `version: 7` for the
[Usage page](#usage-page) and [pages that show a file](#web-pages-and-browser-profiles); the reader
also takes `version: 1`, for
its [step](#project-identities). All retained fields are required, including
`terminalDirectories`, `projectOrder` and `workspaceOrder`; the exceptions are `agentSessions`,
`endedTerminals`, `layoutLineage`, `recentAgents`, `machineStops`, `terminalPrograms` and
`workspaceFolders`, described below. `checkpoint/navigation.rs` has one DTO:
identity-sorted global `directories`, `projects` and `workspaces` arrays. Project rows contain `projectId` and `label`;
Workspace `projectId` is required-nullable. Directory rows contain `directoryId` and `path`, with
fresh Worker ownership supplied during reconstruction. Workspace order is a complete permutation;
empty Project order uses canonical ID order, otherwise it is a complete permutation.
Ungrouped Workspaces, empty Projects, shared or unused Directories and both display orders survive.
The graph permits at most 65,536 Directories, 1,024 Workspaces and 256 Workspaces per Project,
subject to the unchanged encoded bounds.

Unknown, duplicate or missing fields, nested historical navigation, unsupported versions, invalid
references and insufficient identity high-water reject the entire document. Before the first
automatic-update release the repository
[data-boundary version rule](../../../docs/ARCHITECTURE.md#data-boundaries) applied, and since that
release a format change adds a migration step that is never removed, as the local runtime's
[persisted data versions](../../../crates/local-runtime/README.md#persisted-data-versions) describe.
The first such step takes version 1 to 2 ([Project identities](#project-identities)). Files the
pre-release writers labeled 2–7 lack the current shape and are refused as any invalid copy;
relabeling a file is not a supported conversion. The managed recovery policy below preserves them.

### Project identities

Since version 2 every Project identity is in the random form: top bit set, first hex digit `8` to
`f`, a range the allocation counter never reaches, since it stops below it. A Project keeps one
identity on every machine that has it, which is how two Sessions name the same Project: another
Session creates it under the same identity (`project.create` with `projectId`, answered unchanged
when the Session has it), and two Sessions practically never pick the same one.

- **New Projects.** A Session puts a new Project above its highest one by a step of at most 2^96,
  derived from the Session identity, which the adapter draws from operating-system randomness, and
  the next counter value. The transition stays deterministic, a deleted Project's identity does
  not come back, and the new Project sorts last: the protocol keeps Projects in identity order, and
  a Client of an earlier version predicts a Project it creates as the last one. A creation that
  cannot sort last is refused as exhausted instead, which only a Project named with the very top
  identity causes.
- **The step from version 1.** Each Project takes a random identity rising in the registry's order,
  so that order and an implicit display order stay as they were, and the Project order and every
  member Workspace follow through one table; nothing else in the payload names a Project. A
  version 2 document with a counter-form Project, or a version 1 document with a random-form one,
  rejects the entire document.
- **When it runs.** The managed Server runs the step with a seed from operating-system randomness
  when it loads the store and when a restart's successor takes over, before any Client or Worker
  is served. The store first copies every slot into this version's upgrade folder, which a held
  earlier version restores after a fallback, then publishes the upgraded payload
  ([storage contract](../../../crates/local-runtime/docs/windows-checkpoint-storage.md#state-and-publication)).
  Every start is a new Session at revision 0 for every Client, so no Client folds the new
  identities onto an old baseline.
- **Failure.** When the seed, the step, a copy or the publication fails, nothing is replaced, and
  `checkpoint-upgrade-failed` is logged with its `stage` (`seed`, `step` or `publish`) and the I/O
  error kind. The Session then runs on the version 1 payload: it gives new Projects counter
  identities, writes version 1, answers a named identity as unavailable, and the next start tries
  again.

### Areas and Panel contents

Version 3 adds a Workspace's optional `layout` and a Panel's `content`, spelled as the
[Workbench projection](../../../schemas/workbench/README.md#areas-and-panel-contents) spells them;
a file content keeps its path and editor text, either null while it has none, its label and machine. A version 2 document is a version 3
document without them, so no step converts it. The writer writes version 3 only while some
Workspace has a layout or some Panel holds a file, and version 2 otherwise, so an earlier version
keeps reading a Session that uses neither. A layout that shows only what its
Workspace shows without one reverts to none on commit, as the
[Workbench authority](workbench-authority.md#scope-and-ownership) states, so a Session whose last
floating Area goes writes version 2 again. A Session that runs on its version 1
payload after a failed step keeps writing version 1, in either shape. Every layout and content
identity lies within `lastIdentity` and is unique among the document's identities.

Development builds once wrote version 3 with a Panel's `contents`, a list in which a Panel stacked
several contents. The reader splits such a Panel as it loads, and the next write spells the result
anew: the first content stays in the Panel, since no window's shown content is stored, and each
other becomes a Tab of its own right after the Panel's Tab, in the same Area of Tabs and in their
order, with that Tab's group, pinned state and machine, an automatic label, and the next identities
after `lastIdentity`. A list that is empty, or whose only content is a terminal, is invalid.

### Web pages and browser profiles

Version 4 adds a Panel's `web` content and the navigation's `browserProfiles`, spelled as the
[Workbench projection](../../../schemas/workbench/README.md#web-pages) spells them, profiles being
deleted included. A version 3 document is a version 4 document without them, so no step converts it.
The writer writes version 4 only while some Panel holds a page or the Session keeps a named profile,
and an earlier version otherwise. A page of a Temporary profile is never written: the writer leaves
it out with what only it filled, as a Client without `workbench-web-pages` reads the Session, so
such pages end with the Session, and a document holding one is invalid. Every page and profile
identity lies within `lastIdentity` and is unique among the document's identities.

Version 7 adds the `fileUrl` of a page that shows a file, in place of its `url`. The writer writes
version 7 while some page it keeps shows one, and an earlier version's document that holds a
`fileUrl` is invalid.

### Agent drafts

Version 5 adds a primary Presentation's `agentDraft`, spelled as the
[Workbench projection](../../../schemas/workbench/README.md#agent-drafts) spells it: the Agent,
choices, folder and machine of a start a person has not started yet. A version 4 document is a
version 5 document without them, so no step converts it. The writer writes version 5 only while
some Panel's primary Presentation holds a draft, and an earlier version otherwise, so an earlier
build refuses only a checkpoint that holds a draft. Restore commits each draft unbound in its place
and never starts it: it is no restore target, held or launched. What a person wrote for a draft and
the state, reason and rows of its last start are never written.

### Page of ports and processes

Version 6 adds a Panel's `processes` content, spelled as the
[Workbench projection](../../../schemas/workbench/README.md#page-of-ports-and-processes) spells it:
its identity and the category it shows, never what it lists. A version 5 document is a version 6
document without one, so no step converts it. The writer writes version 6 only while some Panel
holds the page, and an earlier version otherwise, so a Session that never opened it stays readable
for an earlier build.

### Usage page

Version 7 adds a Panel's `usage` content, spelled as the
[Workbench projection](../../../schemas/workbench/README.md#usage-page) spells it: its identity
alone. A version 6 document is a version 7 document without one, so no step converts it, and the
writer writes version 7 while some Panel holds the page.

Canonical split ratios remain retained; see [shared ratios](shared-split-ratios.md).
`lastIdentity` and each profile `counter` are canonical nonzero 32-character lowercase hex.
Every Presentation binding is `null`; `customLabel` is required-nullable.
`checkpoint/contexts.rs` owns the retained graph shape: Tab `automaticLabel` and `groupId`,
Split `ratio` and Presentation `binding` are explicit even at their default or
null values. Earlier builds also wrote Panel `rightClick` (`orchbee` or `panel`); restore reads
either value and drops it, and a new checkpoint omits it. Any other value is still refused. The runtime-only `launchProgram`, `launchFailure`, `agentNotResumed` and `agentStartFailure` fields are not admitted into retained configuration.
Retained navigation stores the protocol Workspace shape, so Workspace `automaticLabel` keeps its
protocol omission rule: it appears only when true, and its absence restores a fixed name.
Optional `terminalDirectory` is retained the same way. The directory Server last sampled for each
first terminal is process-local and is not retained; see
[automatic Workspace names](../../orchbee/docs/native-location-labels.md#automatic-workspace-names).

### Per-terminal directory restoration

The required `terminalDirectories` list stores stable `presentationId` and validated `path` pairs.
A row may also name the Presentation's kept output with an optional `output` token, the file's
number written as 16 lowercase hex digits and never zero (see
[Terminal output replay](#terminal-output-replay)).
Primary and child Presentations remain independent. Null lists, duplicate/foreign members and
invalid paths reject the entire document; the 2 MiB limit remains.

After request/background quiescence, clean stop takes a fresh bounded observation through the
existing private viewer owner before Worker disposal. A valid terminal-reported directory takes
precedence over the root process directory; no child process's directory substitutes for the root's
but [an Agent's](#the-directory-of-an-agent). The final physical membership and Worker generation
must still match. Unknown detach remains owned by the stopped process observer, fails this stop
attempt and preserves the preceding checkpoint; a later stop may settle that exact attachment.

During normal operation the existing process sampler caches only its already observed validated directory, with the exact Worker generation, Host terminal identity and sample start time. Cached capture rechecks current physical membership under the Session gate. Stale, removed or replaced bindings contribute no directory. An unavailable observation does not fabricate a directory or erase retained restart intent. Saving never opens a viewer, samples processes or reads screen contents for directories; only
[terminal output replay](#terminal-output-replay), when it is on, reads recent output before a
save.

A terminal that its Host no longer runs keeps the last directory the sampler cached until another
takes its place. A terminal on a remote node keeps it too, also while its machine cannot be reached,
else the one its creation named: no save, the clean stop's included, samples a node afresh. One
started elsewhere because its machine could not tell whether it still has the directory keeps that
directory until it leaves the one it started in. Both are replaced by
[an Agent's](#the-directory-of-an-agent) in the same way. The path is stored as that machine spells
it. The checks below that a directory still exists are this computer's; whether a node's terminal
has its directory only its machine can say, when the node
[starts it again](../README.md#remote-node-loss).

Capture maps admitted observations to current Presentation identities. If observation is unavailable, retained restart intent remains; otherwise ordinary workspace/home defaults apply. Removed members disappear. Fresh launch prefers the retained directory, then workspace default; if that selected path no longer names a directory, restore holds the Presentation instead of launching (see [Held restore](#held-restore)). A terminal that had ended before the save launches nothing at all ([Ended terminals](#ended-terminals)). This restoration policy does not alter explicit user launch validation. The shared PowerShell prompt synchronization also runs in restored encoded-command shells, so directory changes after a provider exits can be observed.

Evidence must cover exact identity/revision fences, primary/child separation, incompatible-format rejection, malformed rows, capture/reconstruct without live authority, unresolved viewer cleanup, actual Windows directory changes and a deleted saved directory. A process launch witness alone does not prove this directory lifecycle.

#### The directory of an Agent

An Agent finds its conversation by the directory it runs in, and the terminal around it may name
another: PowerShell is in a new one only from its next prompt on, so not in the one that
`cd project; claude` went to, a subshell changes only its own, and OpenCode enters the one it is
given. Where the two differ, a save, a restart in place and a node that starts its terminals again
therefore name the Agent's own, as the last sample gave it, while the Agent runs there or left only
just before. Where a launcher started the Agent and waits for it, the Agent's process counts: on
Windows those of programs in Python go to the temporary directory meanwhile. The live directory that
Clients show stays the terminal's.
`process_observation/opening_directory.rs` decides it from the spelling of the paths alone, since a
file system that does not answer could keep the Session waiting. The terminal's own stays where:

- it may name the same directory by a link: its root process is in the Agent's directory too, and
  both names end alike;
- the Agent is in a worktree that Claude Code made below `.claude/worktrees` and the terminal is in
  the checkout it belongs to: Claude Code finds the conversation from there and goes back into the
  worktree by itself, if that still exists. A terminal elsewhere is given the checkout;
- an option the Agent was started with, such as `--cwd web`, names its directory from there, since a
  resume types that option again.

### Per-Presentation Agent session references

`checkpoint/agent_sessions.rs` owns the `agentSessions` list of `presentationId`, `provider`,
`sessionId` and optional `arguments` and `configDirectory` rows. `provider` is one id of the closed
`AgentResumeProvider` table, and `sessionId` must be valid in that provider's own id grammar; the
[provider table](agent-session-resume.md#provider-table) lists both. The id is stored verbatim,
never case-folded, as `RetainedAgentSession`. `arguments` holds the run's
[carried options](agent-session-resume.md#carried-options): at most 32 tokens of at most 1024 bytes
in all, each a nonempty word of ASCII letters, digits and `_-=:/\.+`; the writer omits an empty
list. `configDirectory` is the absolute path of the run's
[configuration directory](agent-session-resume.md#configuration-directory) where that is not its
Agent's usual one. Each row names a distinct member Presentation that also has a
`terminalDirectories` row, and `(provider, sessionId)` pairs are distinct. A null list, a non-member
or duplicate Presentation, an unknown provider, an id invalid for its provider, an invalid
`arguments` list or `configDirectory`, a duplicate pair, a row without a directory row or an unknown
field rejects the entire document. An older build therefore rejects a document with a provider it
does not know, or with a row that carries `arguments` or `configDirectory`, and loses that layout
once.

The writer always emits the list. Unlike every other retained field it may be omitted on read,
where it means no references: an omitted list cannot name anything to resume, so a document written
before the list existed keeps its layout. A present list is validated strictly.

Reconstruction keeps the rows as pending restart intent on `WorkbenchAuthority`, keyed by
Presentation, the same way it keeps restart directories. `take_pending_agent_session` consumes an
entry without changing the Workbench revision. Capture writes, for each member in capture order, its
live reference if the runtime supplies one, else its still pending reference, which a Server that
took the terminal over consumes with its first sample of it, and only when the same checkpoint has
that Presentation's directory row. The first member keeps a shared
`(provider, sessionId)`; later duplicates are dropped. Observed bindings must belong to a Worker of
the Session, this computer's or a remote node's, and to current members, one per terminal. When recording is off the runtime supplies no
observation set and capture writes no rows, pending ones included. Removed members disappear.
[Agent session resume](agent-session-resume.md) owns which live reference the runtime supplies.

### Machine stops

`machineStops` lists each Presentation whose terminal a machine stopped for good, as
[remote node loss](../README.md#remote-node-loss) records a reclaim or a removal: its
`presentationId`, the `machine` whose remote node ran it and the `reason`, `reclaimed` or `removed`.
Each row names a distinct
member Presentation, and there are at most 1,024; a non-member, a repeated Presentation, an unknown
reason or field, or a longer list rejects the entire document. The writer emits the list only when
it holds a row, so a Session that never had one writes what earlier builds read, and an omitted
list reads as empty. Reconstruction keeps the rows on `WorkbenchAuthority`, so neither startup nor
a node that serves again starts such a Presentation, and capture writes the stops of current
members only, so a closed Presentation's stop goes with it.

Recording a stop advances no Workbench revision. The running saver also watches the count of the
stops' changes and saves either after its debounce, and each save reports the count it holds, for
which a reclaim's acknowledgment to the machine waits.

### Workspace folders

`workspaceFolders` lists the folder each Workspace last used on each machine it left, which a
[change of its machine](workspace-terminal-directory.md#remote-nodes) back there takes up: its
`workspaceId`, the `machine` the folder is on, omitted for this computer, and the folder's `path`,
oldest first. Each row names an open Workspace and a machine no other row names for it, and there
are at most 1,024, past which a change drops the one left longest ago; a closed Workspace, a
repeated pair, an invalid path, an unknown field or a longer list rejects the entire document. The
writer emits the list only when it holds a row, so a Session whose Workspaces never changed machine
writes what earlier builds read, and an omitted list reads as empty. Capture writes the rows of open
Workspaces only, so a closed Workspace's folders go with it. A row changes only with the change of
machine that commits a new revision, so the running saver needs nothing more to notice it.

### Terminal programs

`terminalPrograms` says what a restart starts for each terminal created with a program of its own:
its `presentationId` and `launch`, the absolute `exec` with the `args` it started with, or no
`launch` for a terminal that ran a command, which the row does not repeat. A shell given nothing to
run and the program of one of the Session's launch profiles start again; every other program is a
command, which [never runs again](#ended-terminals). `LaunchCapture::restarts` decides that when the
Server starts or adopts the terminal, so deleting the profile later changes nothing, and a terminal
restored with its program keeps its row at every later restart. A terminal created without a program
of its own has no row. A repeated or foreign row, an invalid `launch` or an unknown field rejects the
entire document. The writer emits the list only when it holds a row, so a Session without one writes
what earlier builds read, and an omitted list reads as empty: its terminals start the default program.

### Recent Agents

`recentAgents` is the Session's Recent list: at most 8 startable provider ids, newest first, each
once. The Server's Agent catalog owns the list and its feeding (see the
[Server README](../README.md#agent-catalog)); the checkpoint only carries it. An unknown or
non-startable id, a repeated id or a longer list rejects the entire document, so an older build
loses a layout whose list names a provider it does not know. Like `agentSessions`, the writer
always emits the list and an omitted list reads as empty. Capture writes the catalog's list as it
stands; startup hands the saved list back to the catalog before any Client connects.

A Recent change advances no Workbench revision, so the running saver's debounce does not see it on
its own. It reaches disk with the next save another change triggers, the 30-second refresh or the
final capture at stop.

The encoded checkpoint limit is 2 MiB. The reconstructed Snapshot must pass the existing complete
graph validator and 1 MiB wire bound; the catalog keeps its 64-entry and 256 KiB bounds. All owned
structural/profile counters must be distinct and at most `lastIdentity`, which stays below the
random Project range; Project identities follow [their own rule](#project-identities). References
are validated by the Snapshot owner. A forged bound Presentation, foreign Worker during capture, invalid path,
missing membership, malformed launch definition or high-water counter below a retained ID rejects the whole
operation. JSON encoding alone does not establish graph validity.

The domain performs no filesystem access or process launch. Storage must admit private
paths, publish complete records, distinguish absence from corruption, and retain failure evidence.
Startup restoration must establish new physical bindings and account for interrupted operations;
returning an unbound authority from this codec is not proof that a usable session has resumed.
Format changes follow the
[persisted data versions](../../../crates/local-runtime/README.md#persisted-data-versions) rules;
there is no permissive fallback.

## Held restore

When the directory a target would start in (its retained directory, else the Workspace default)
does not name an accessible directory, restore does not launch it. A target whose terminal had
ended is held whatever its directory, as [Ended terminals](#ended-terminals) states. `hold_restored_terminal`
commits the Presentation unbound in its place with a `directory-unavailable` launch failure that
names that directory and whether a retained Agent reference still waits (only while resume is
enabled; otherwise the reference is consumed as before). The restart directory and Agent reference
stay pending on `WorkbenchAuthority`, so every capture while the Panel is held writes the same
directory row and Agent row, and launch facts stay unchanged.

Nothing retries automatically. `panel.restore-terminal` names the exact Context, Tab, Panel and
Presentation and is decided against the current hold, not the expected revision; it is not
journaled. `directory: saved` probes the held directory outside every gate. A directory that is
still unavailable answers `unavailable/directory-unavailable` and keeps the hold. An available one
binds and launches through the same reservation and 80x24 geometry as restore, then hands a still
pending Agent reference to the resume driver once the shell started. `directory: home` drops the
restart directory and Agent reference in the same critical section and launches with no cwd, so the
Worker home applies and the next capture records what the new shell reports. A request that no
longer names a held Presentation is rejected with `panel-unavailable`. Closing a held Panel is an
ordinary Panel close.

The handed-over reference joins the running resume driver, or starts a new run when the driver
already ended, so a successful Retry resumes the Agent at once under the same rules as startup. See
[Agent session resume](agent-session-resume.md#retry).

### Ended terminals

A terminal that had ended stays ended across a restart. The Session records the validated end of
each terminal with that binding, on whichever machine it runs, and the folder it was launched in. `checkpoint/ended.rs` owns the optional `endedTerminals` list a save writes for each
bound member whose terminal had ended: `presentationId`, `end` (`{"kind":"exited","code":N}`,
`{"kind":"signaled","signal":N}`, `{"kind":"unknown"}` or `{"kind":"failed"}`) and an optional
`output` token, which that member's `terminalDirectories` row then omits. A terminal whose directory
was never sampled is saved with the folder it was launched in. A duplicate or foreign row, any other
kind or field, or an output token in both lists rejects the whole document; an empty list is
omitted.

A computer that goes down ends its programs one after another, and Orchbee's own perhaps last and
without a word. A terminal whose end was noted no longer than 15 seconds ago, and an Agent that ended
in its terminal that lately, therefore count as still there in every save that no other may follow: the
background saver's and the one after the Worker ended. Once the 15 seconds are over, another save
follows that names the end. The final capture of a stop somebody asks for and an update's exact
capture name every end at once, since until then the Session watched all of it. On another machine
that is out of reach, the 15 seconds count back from when its node was lost, in every save, those two
included.

A terminal that was still running a command ends with the restart, since no command runs again and no
other program stands in for one. Unless its Agent resumes there, restore holds it as ended with
`{"kind":"unknown"}`, which later saves write as such a row.

Restore launches nothing for such a member. `hold_ended_terminal` commits it unbound with an
`ended-before-restart` launch failure that names how it ended and the folder a new shell starts in,
none for the home folder, and drops its Agent reference, so no conversation resumes. The end and
the kept output stay pending on `WorkbenchAuthority`, so each save while it is held writes the same
row. `panel.restore-terminal` with `directory: saved` reopens it in that folder below its kept
output; a folder of this computer that is gone, or one its remote node cannot tell about, answers
`unavailable/directory-unavailable` and keeps the hold, one that node finds gone or cannot open gives
way to that machine's home, and `directory: home` starts it in the home folder. The row leaves with the new binding; closing the
member is an ordinary close. The Server sends the launch failure only to a Client that negotiated
`ended-before-restart`; any other sees an unbound member.

## Terminal rebind preparation

`checkpoint/restore.rs` enumerates every unbound primary and child Presentation in Workspace Context, Tab and depth-first tree order. Each target carries the fresh Session/local Worker, exact member identities and separate retained/Workspace directory intent. Read-only registration visits every primary and child; destructive operations retain their own guards. An unconfigured Workspace without retained cwd uses Worker home.

`prepare_restored_terminal` rechecks Session, local Worker, membership, unbound status and the cwd
default, then validates and prepares the entire resulting projection/publication before mutation.
Dropping preparation changes nothing. Commit sets exactly one binding, with the launched program
its fresh reservation planned, and advances revision;
structural identities, allocator high-water, labels, order, groups and profiles remain
unchanged. Already-bound targets and duplicate physical terminal bindings are refused.

Preparation creates no process and replays no command. The managed coordinator prepares a fresh terminal reservation with the canonical binding, commits both under one lock, then dispatches and settles that exact physical request before exposing Clients. A Server that adopts its predecessor's Host instead binds each Presentation whose recorded terminal the Host confirmed to that terminal, with its recorded program, and dispatches nothing for it ([Binding record](#binding-record)). Restored snapshot bindings are the only attachment selection source; there is no reconstructed Open reference. Planning tests alone do not establish runtime integration.

## Managed startup and clean stop

Managed startup opens the exclusive `SessionStore` in the Session folder,
`<data root>/sessions/<session>`, and parses its
committed copies before spawning a Worker. The storage owner selects the latest completely validated
payload from three slots. Invalid copies are retained and produce a visible restore notice; if all
copies are invalid, startup explicitly reports an empty restoration. Missing data means a new Workbench.
Private-path or filesystem admission failure still aborts startup. See the
[Windows checkpoint storage contract](../../../crates/local-runtime/docs/windows-checkpoint-storage.md).
Default and named activation publish the current version 1 durable record before storage use.
The Server admits the exact durable shape before opening the store, including pending-file cleanup.
`SessionStore::read_validated` treats every invalid payload as an unreadable copy: select a
valid slot or report an empty restoration, preserving invalid bytes until they are archived before
replacement. No domain parsing failure is a special fatal migration error; filesystem admission
errors still abort. Uncommitted pending-file cleanup remains unchanged.

`WorkbenchCheckpoint` is an admitted
configuration value: private graph-validation identities never become a runnable authority. Only
reconstruction with the fresh Session and admitted Worker creates the new authority.

Restoration starts each terminal that was running with the program it was created with, on whichever
machine it ran, where [its row](#terminal-programs) names one, and with the current default program
from the Session's last valid settings where it has no row. A program that is gone fails its launch
as any creation does; no other one takes its place. An Agent whose terminal's own program comes to
no shell's prompt resumes in the default program instead, or in the System shell where that comes to
none either. This policy never replays a prior command: a terminal that ran one is held
[ended](#ended-terminals).

Before launch IPC, the coordinator prepares all fresh shell reservations and Workbench bindings. Failure before dispatch leaves no Host/terminal; it terminates the creation-owned Worker and confirms exit. Each prepared request dispatches and settles once; failure/unknown outcomes remain explicit and are never retried automatically. Restored directories precede Workspace/home defaults; a target whose selected directory is missing or inaccessible is held, not launched, and one whose terminal had ended stays held as ended. Geometry starts at 80x24 with 8x16 cells until resized. Primary and child members restore without an extra Tab. Undispatched requests settle unavailable at the deadline. Later boot failure stops maintenance, requests owned Host/terminal shutdown, confirms Worker/transport exit and stops observation. Unconfirmed cleanup retains recovery state; Worker termination alone does not prove Host cleanup.

A Presentation of a Workspace on a remote machine launches nothing at startup, since its terminal
runs only on that machine: one the binding record keeps there is bound again
([Remote nodes](#binding-record)), one whose terminal had ended or ran a command is held ended, and
every other one starts again on the machine's node once a Worker of the node serves, as
[remote node loss](../README.md#remote-node-loss) states.

Clean stop saves after request/background quiescence and before Worker disposal. Encoding or
publication failure prevents disposal and fails the attempt; preceding valid snapshots remain,
and any displaced invalid original remains in its raw archive. A failed Windows stop then waits for
its retry; a failed macOS or Linux attempt ends the Session's processes by force and takes no other
capture ([POSIX startup](../README.md#managed-linux-and-macos-session-startup)), so the next start
restores the newest valid snapshot before the failed one. Clean stop first joins the Agent
resume driver, which starts after restoration settles and the process observer starts, so a
reference not yet attempted stays pending for the final capture
([Agent session resume](agent-session-resume.md#delivery)). It then drains the single
background saver and performs fresh directory capture
and final publication before Worker disposal. A late background write cannot replace this final snapshot.
A stop after the Worker exited has nothing to sample. Its final capture keeps each terminal's last
cached directory, fenced to its exact physical generation as a background save fences it, else its
restart directory, and it publishes only once that Worker's Host is observed absent.
Fresh physical creation establishes terminal bindings. Client and history recovery remain separate. Activation markers retain their existing recovery semantics on failed boot.

macOS runs this startup, clean stop and the running save model in the same Session folder under
its POSIX data root, with the same storage owner, record format and restore notice. Kept terminal
output and Agent session references ride on a macOS checkpoint as on Windows
([Terminal output replay](#terminal-output-replay);
`local_terminal_service/checkpoint/riders/resume.rs`), and its restore resumes each Agent in
managed zsh, bash or fish ([Agent session resume](agent-session-resume.md)). A macOS stop, an `exit`
included, disposes every terminal and stops the Host, so its next start relaunches them from the
final capture, each showing its kept output first while the preference is on. A stop whose attempt
failed ends them by force and still completes; its next start relaunches them from the newest valid
save, the final capture only when the attempt failed after publishing it. A Session that ended
without its stop has no final capture: once activation has recovered it, which waits until every
recorded process is gone and refuses while its Host holds its lock, startup restores the newest
background save and the output that save named, at most one save period old. No restore therefore
starts beside a running terminal.

## Running save model

The managed Server owns one background saver after terminal restoration has settled. It watches committed Workbench revision; each change restarts a 500ms debounce.
Every 30 seconds it also captures cached directories. Agent session rows come from the same
capture, and another one follows once [another machine](agent-session-resume.md#another-machine) told
another session of a run there. What an Agent does moves no revision but may begin or open a
conversation: it starts or changes its state, someone presses Enter at it, or it
[tells its terminal](agent-session-resume.md#the-agents-own-report) how it comes back. That is saved
one second later, when the Agent's own files name the conversation, or five seconds after the first
of several that follow each other closely, and never within five seconds of another save. Such a
save captures no terminal output. No terminal screen, history, Agent conversation or live controller
state enters the payload; kept terminal output lives in its own files, which the payload names only
by number.
The pending work is one latest snapshot, not an unbounded queue.
When every retained copy was invalid, the saver retains the exact initial empty checkpoint in
memory and does not publish that baseline. A later layout or cached directory
change must alter the complete checkpoint before automatic publication can replace an invalid slot.
This suppression applies only to unattended background saves. An explicit `server stop --confirm`
confirms the current workspace, so its fresh final capture may publish the unchanged empty state;
the storage owner archives the displaced invalid bytes before that commit.

Capture takes the existing Session gate only to build a bounded configuration value and then releases
it. Filesystem validation, preservation, flush and replacement happen outside the gate, on the single
writer. Revision changes during I/O remain dirty and schedule another capture. A failed save keeps
the previous valid copies and a bounded error state; it does not terminate a terminal or authorize a
fresh Session. The saver must settle before final clean-stop capture. Failure to join it fails the
attempt rather than allowing two storage writers; a macOS or Linux stop then completes after its
forced end, which takes no capture, so the saver stays the only writer until the process ends.

## Binding record

Each Session also keeps `bindings.json` in its Session folder: which running terminal each
Presentation shows and what this Server issued for it, so that a Server which did not create those
terminals can adopt them from their Host. `binding_record.rs` owns the document;
`local_worker_service/managed/checkpoint/bindings.rs` owns when it is written; the
[storage contract](../../../crates/local-runtime/docs/windows-checkpoint-storage.md#binding-record)
carries its bytes. Two readers outside the Server read part of it, without the store, and write
nothing: crash recovery its Host entries, and the
[Session switchers](../../orchbee/docs/session-switcher.md) each node entry's machine and how many
terminals and recorded stops it holds, for a stopped Session's Delete confirmation.

- **Contents.** One JSON object of at most 1 MiB with snake_case members and identities as 32
  lowercase hexadecimal digits: `version` 1; `extensions`; the activation id of the generation that
  wrote it, a diagnostic only, since validity comes from the running Host; the Session Worker id;
  `next_identity`, the identity the coordinator allocates next; one entry for each running Host of
  the Session, with the process id and creation time `session.json` registered and the epoch its
  terminals carry; and one entry per terminal. A terminal entry holds the product Terminal ID, the Host creation, epoch and
  terminal ids, whether it awaits its start or started, the highest fence issued for it and the Close
  in flight on it (operation id, attempt generation, step, effect-unknown): the fields of
  `AdoptBinding`. Beside them it holds what serving the terminal needs: the Presentation that shows
  it and the program name that Presentation displays, the creation request a Client's start names, the
  geometry it started at, whether its start was deferred, whether it is an interactive shell, and its
  Launch Profile provenance and explicit launch selection. `extensions.nodes` holds one entry for
  each remote node that keeps a terminal of the Session, one that only waits to be stopped on a
  machine nothing else names included: its machine, the Worker id each of the
  node's Workers connects with, an entry like a terminal entry for each of its terminals a
  Presentation shows, and one for each terminal whose stop is recorded, by a Close while no Worker
  of the node served or by a Session stop that left it running, with the `AdoptBinding` fields but a
  Close in flight, the creation request, the geometry it started at and whether its start was
  deferred. A node entry names no Host: the node's Worker finds its own. `extensions.agents` holds
  each Agent recognition the Server proved, for a successor to keep reading an Agent whose image an
  updater renamed: the Worker id and product Terminal ID of its terminal, the process id and creation
  time of the process the Agent runs as, the provider, the image that named it, and the SHA-256
  digest of that process's command line. `extensions.starts` holds each start of an Agent by another,
  for a successor to keep giving the started Agent's
  [last answer](../README.md#file-bar) to its starter alone: for each of the two, the Worker id and
  product Terminal ID of its terminal, and the process id and creation time of the process it runs as.
- **What is left out.** Popups, which no Presentation shows; a binding whose launch or start is in
  flight, unknown or unavailable, as a Worker replacement leaves them out; and a binding no
  Presentation shows, which stays in the coordinator only for replay. A Host's epoch is the one its
  Worker wrote into `session.json`; a lone Host without one takes the epoch every remaining terminal
  shares. A terminal no running Host serves is left out, and when those terminals share no epoch, or
  several Hosts have none, they are left out with a diagnostic. A remote node's terminals run in no
  Host of this computer, and none of them is left out for that.
- **Rules.** It belongs to the class of `session.json`: two installed versions read it at once, later
  facts go into `extensions`, which a writer that adopted the record writes back unchanged, and
  nothing restores it from a backup. It is not a versioned record of the
  [persisted data versions](../../../crates/local-runtime/README.md#persisted-data-versions) rules: it
  never migrates, and a reader that cannot use it (another version, an unknown member outside
  `extensions`, or contents that contradict each other) treats it as absent. `nodes`, `agents` and
  `starts` are the members of `extensions` this build reads and writes itself: one it cannot use, by
  its shape, its bound, or entries that contradict each other or the rest of the record, reads as no
  node, no recognition or no start, leaves the rest of the record usable, and is not written back. Every
  publication passes the same decoder first, and its nodes must decode back. A record over the
  bound is written without the launch selections, the Agent recognitions and the starts, with a
  diagnostic; one
  still over it is not written.
- **When it is written.** The saver looks at the settled bindings, their fences, geometry and Closes
  in flight, the Agent recognitions, the starts, and the Workbench revision on every poll; it writes 500 ms after the first change it
  has not written, without restarting that wait for later changes, and skips bytes identical to the
  last ones it wrote. While the Host is starting or cannot be observed, the write waits one second.
  On Windows the Server's [move turns](../README.md#managed-worker-replacement) write it before
  and right after every turn, so it names each Host a turn started and each terminal it moved. Every final capture,
  of a stop or an `exit`, writes it right after the final checkpoint. Once the Worker's disposal,
  or the stop after that Worker exited, ended the Host and the remote nodes that serve answered, a
  stop writes it again with only the nodes still running terminals of the Session, each terminal a
  recorded stop, and removes it when none is left; an `exit` keeps the Host running and leaves the
  record in place.
- **Adoption.** A Server started for a generation that kept its predecessor's running Hosts decodes
  the record whole and requires an entry naming each Host `session.json` registered; crash recovery
  already read only those entries before admitting the generation. Each recorded terminal
  whose Presentation the restored checkpoint holds is offered to the Host's adoption; a confirmed one
  is bound to its Presentation without a launch, kept-output replay or Agent resume, and one the
  Host no longer runs leaves its Presentation unavailable. Every other Presentation restores as
  [above](#managed-startup-and-clean-stop). The Server's
  [cold adoption](../README.md#cold-adoption) owns the sequence and its failures.
- **Remote nodes.** Every start reads the node entries of the record its predecessor left, whether
  or not it adopts a Host here, and then allocates no identity below the floor an adoption uses, so
  none a node's terminal holds is issued again. Each node terminal whose Presentation the restored
  checkpoint holds is bound to it again, and each recorded stop entered again, under a Worker
  generation reserved for that node, which no Worker is admitted with; a terminal whose Presentation
  is gone is not entered. The Server then reaches the node as after a loss, and its next Worker
  adopts them, as [remote node loss](../README.md#remote-node-loss) states. A node whose Workspaces
  keep a Presentation no entry binds again is reached the same way, under a generation reserved
  for it, to start that terminal there again.
- **Agent recognitions.** Every start takes up the recognitions of the record its predecessor
  left; one names its Agent only for a terminal the Session still holds, while the same process
  reads with the same command line, as the
  [process identity state](agent-canonical-model.md#process-identity-state) states.
- **Failure.** A record that cannot be captured or published is removed, since it no longer
  describes the Session, and tried again a second later; removal failures and repeated causes are
  reported once as diagnostics. The record never fails a save or a stop.

## Record of icon choices

A Session keeps the icon a person chose for each Project and each Workspace
([wire contract](../../../schemas/workbench/README.md#project-and-workspace-icon-choices)). The
Workbench authority owns the choices beside the Workbench, not in it: a choice moves no Workbench
revision, and the choices have a revision of their own that starts at 1 with each Server process. A
choice is taken only for a Project or Workspace the Session keeps now, stays with a Workspace that
moves between Projects, and goes with its Project or Workspace: each read, each choice and each look
of the record's writer first drops the choices of what the Workbench no longer holds, which costs
one comparison while the Workbench revision stands, and publishes that as a change. Two Clients that
choose at once are served in the order the Session's single owner takes them, so the later choice
stands and both see it.

A managed Session keeps the choices in `navigation-icons.json` in its Session folder, not in the
checkpoint: images would not fit the checkpoint's bound, every commit would write them again, and a
checkpoint version that knew them would lock earlier releases out of the Session.
`navigation_icon_record.rs` owns the document, `version` 1 with `extensions` written back unread and
each choice in its wire shape, so a change of the wire shape is a change of this format;
`local_worker_service/managed/checkpoint/navigation_icons.rs` owns when it is written; the
[storage contract](../../../crates/local-runtime/docs/windows-checkpoint-storage.md#record-of-icon-choices)
carries its bytes. The saver writes the record half a second after the first unwritten change, and
each final and exact capture writes it at once. A write that fails is reported by its stage and
cause and fails no save, stop or restart: the record then holds the earlier choices, and the next
look tries again. No choice, image or data address reaches a log, a diagnostic or a refusal.

Startup gives the record's choices to the authority before the saver starts and before any Client is
served. The authority takes each choice as far as it keeps such a choice now, for a Project or
Workspace the restored Workbench holds; a record that held more is written again, so a choice never
reaches a later Workspace that takes the same identity. A record of a later version is neither used
nor replaced, so that the release that wrote it finds its choices again, and the Session then keeps
choices in memory only. Any other record this build cannot read counts as none and stays until a
change replaces it. An absent record means no choices, and nothing migrates. A direct Server, which
has no store, keeps choices in memory only, and `session create --copy` carries none.

## Terminal output replay

The `restoreTerminals` preference (`terminal.restore_after_restart`, on by default) keeps each
terminal's recent output on this computer and shows it again after a full Server restart, on every platform. `terminal_output.rs` owns the payload, the
caps, the file numbers and an in-memory index of what each live terminal last kept;
`local_terminal_service/terminal_output.rs` connects it to capture, saves and restore. The Server
reads the preference at every save and restore, so a change from any writer applies at the next
save.

- **What is kept.** The last 2000 logical lines (scrollback and screen, unwrapped) with their styles,
  at most 1 MiB less a small reserve for the divider; the oldest lines go first. A terminal showing
  the alternate screen keeps its previous file, so full-screen programs are never kept. Control
  characters other than the style sequences are dropped.
- **Capture.** Before each background save the saver captures every live terminal on a temporary
  viewer through the shared observer slot, spending at most 5 s; a terminal whose content revision
  did not change is not reread, and one that has ended is read up to its last screen. The clean-stop capture runs after the directory sample with the same
  viewer cleanup rules and spends at most half the stop's remaining budget. A busy observer, a failed
  capture or a missed deadline keeps that terminal's previous file and writes a diagnostic.
- **Files.** One file per Presentation in the private `terminal-output` folder beside the checkpoint
  slots, written atomically and named `<number>.bin`. Numbers count up from the highest kept file,
  and the index remembers a digest of the Presentation id and content it wrote, in memory only, so
  unchanged output is never rewritten. The payload begins with the owning Presentation
  id and the time it was kept. A bound terminal of this computer names only output captured from
  it; a restored Presentation that is still unbound (held) keeps naming the output it was restored
  with.
- **Deletion.** After every committed save the Server removes each file the checkpoint does not name,
  so a closed terminal's file is gone by the next save. With the preference off the checkpoint names
  none, so every file goes at the next save; turning it off through the Server's settings removes
  every file at once.
- **Replay.** Restore reads the named file only while the preference is on. The file must belong to
  that same Presentation; a damaged file or one owned by another Presentation is deleted and never
  replayed. The seed is the kept output, a line break and one dim divider line,
  `Output before restart (<local time>)` in en-US and its zh-CN counterpart, rendered in the
  configured language with the time the output was kept. A host whose local runtime offers no
  local clock, such as one without a readable system time zone, shows the line without the time. It travels with the launch to the Worker,
  which stages it in the Host before the creation; the Host draws it into the new screen as output
  before the program's first byte, so it is never typed into the PTY, and the program starts below
  it. On Windows it is pushed into history above a blank screen instead
  ([Host runtime model](../../terminal-host/docs/runtime-model.md#earlier-output-before-a-restored-child)).
  The capture keeps a soft-wrapped row's trailing blank cells and gives an empty cell as a space, so
  a replayed line wraps and aligns as it did on screen.
  The same preference turns on [Agent resume](agent-session-resume.md): a Presentation whose
  retained Agent reference resumes, at startup or on a held restore in its saved directory, replays
  no output, because the resumed Agent shows its own conversation.
- **Held restore.** A held Presentation keeps its file while held and replays it on Retry, Start in
  home folder or Reopen.
- **Remote nodes.** A terminal on a remote node keeps its output on this computer too. Each
  background capture reaches the nodes' live terminals through each node's Worker, after this
  computer's and within the same 5 s; the clean-stop capture reaches no node, so a stop names what
  the last background save kept, at most one save period old. A node's terminal names the output
  captured from it, else the output its Presentation was restored with, and keeps naming it while
  its node no longer runs that terminal, so the node replays it where it starts the terminal again
  ([remote node loss](../README.md#remote-node-loss)), into a fresh Presentation too. Where no
  folder is known for it, its `terminalDirectories` row names that output with its Workspace's
  folder on the machine.

## Layout lineage

The checkpoint carries `layoutLineage`, a list of `reopened` and `saved` rows, both canonical
identity strings: an open Workspace's or Tab's identity and an earlier identity it stands in for.
The Server adds no rows. Reconstruction admits the list, and every capture writes back, in order,
the rows whose `reopened` Workspace or Tab is still open, so closed ones are dropped at save time
and the list never outgrows what is open. A row whose `reopened` identity is not an open Workspace
or Tab, exceeds `lastIdentity`, repeats, or equals its saved identity, or a list longer than 4096,
rejects the entire document. Like `agentSessions`, the writer always emits the list and an omitted
list reads as no lineage. The lineage never enters the Client-facing Snapshot or the wire.

A `layouts` folder an earlier build kept in the Session folder is neither read nor removed at
start-up; the
[storage owner](../../../crates/local-runtime/docs/windows-checkpoint-storage.md#layouts-folder-from-earlier-builds)
describes it.

## Evidence

Deterministic tests exercise capture/reconstruct with independent graph expectations, nested
splits and child Presentations, profile rebasing, allocation after deleted identities, foreign
ownership, corruption, duplicate/unknown fields, binding injection, graph failures and size limits.
Current-shape fixtures preserve ungrouped membership, display order, unused/shared Directories,
cwd. Strict fixtures cover missing fields and incompatible
versions. Agent session fixtures cover every row fault, each provider's id grammar, the omitted list, round trips into pending
intent, carry-over, take, live override, the directory-row requirement, first-member dedupe and
recording off. A Workspace folder fixture moves a Workspace to another machine and back across a
checkpoint and covers the omitted list and each row fault. Native storage and Server-load witnesses verify fallback/empty notices and exact-byte
preservation for invalid copies, including a preceding version 7 document. Direct Server admission
also preserves pending files when the durable catalog is unsupported. A stored checkpoint slot and
the kept output it names, one pair per released format in the Server-load witness's
`record-samples/`, restore without a notice and replay that output. The Server-load witnesses run
in a POSIX folder on macOS too, and the restore witness checks that a restored terminal launches in
its saved directory.

Icon choice tests cover a choice that stays with a moved Workspace and goes with its Project or
Workspace, each refusal leaving the choices as they were, and a restore that keeps only what the
Session keeps now. The record's tests decode its stored sample, write it back unchanged with a later
release's members, leave a later version alone and count damage as no record. A writer witness
drives the record through the store over a restored Workbench: a choice is written once it has
waited and at a final capture, the next Server gives it back, a record that held more is written
again without the rest, and a later release's record stays byte for byte. A stream witness shows
that a choice reevaluates the read of the choices alone, and that neither a commit nor output
reevaluates that read. A process witness has one Client choose and another read the same choices
from this build's Server, with each refusal answered by name.

Terminal output tests cover the line and byte caps and that only the named Presentation replays,
with a foreign file removed; they and the record-sample witness run on macOS too. The Windows
restart witness `cli_windows_output_replay` drives real
Sessions: kept output for live terminals, a closed terminal's file gone after the next save, the
checkpoint naming exactly the kept files, the replay above the divider and a new prompt in each
terminal's own client text, swapped files deleted and never replayed, and the preference off
removing every file.

Coordinator tests cover joint physical/graph preparation, grouped/pinned/child membership, binding reattachment and explicit unavailable outcomes without replay. Windows storage/process tests cover private
replacement, locking and exact-handle termination. Packaged Windows clean-stop/restart acceptance
compares retained layouts/profiles, fresh runtime identities, shell effects and TUI binding reattachment;
blocked replacement must preserve old bytes and live terminals until an explicit successful retry,
and invalid copies must retain their exact original bytes and produce the declared fallback/empty
notice without bypassing Session-owner admission. Cached-capture tests cover physical replacement,
out-of-order samples and removed members. Scheduling tests use explicit times and delayed writes to
prove debounce, periodic refresh, bounded pending work and final-stop ordering. Native crash/restart
acceptance must compare multiple Tabs, nested splits, labels, directories;
machine reboot and interactive load remain separate evidence obligations.
