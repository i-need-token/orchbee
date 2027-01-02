# Workbench Cross-Language Contract

## Setting keys

[`v1/setting-keys-v1.json`](v1/setting-keys-v1.json) lists every `config.toml` key, in registry
order, with `contractVersion: 1` and the per-platform table names in `platforms`. Each entry has:

| Member                       | Meaning                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `path`                       | Dotted key; `<platform>`, `<action>` and `*` stand for a platform, a Client action and any name, and `[]` for array entries |
| `type`                       | `boolean`, `integer`, `choice`, `text`, `color`, `theme`, `path` or `structured`                                            |
| `minimum`, `maximum`, `step` | Integer bounds                                                                                                              |
| `choices`                    | The strings a `choice` admits                                                                                               |
| `maximumBytes`               | Longest `text` or `theme` value in UTF-8 bytes, or longest JSON encoding of a `structured` value                            |
| `maximumEntries`             | Most entries in a `structured` value                                                                                        |
| `default`                    | Effective value when the key is absent; `null` when absent means no value                                                   |
| `scope`                      | `client` (read from the Client's own machine) or `server` (read from the attached Server's machine)                         |
| `owner`                      | `device` (one value for every Session on that machine) or `session` (each Session's own value)                              |
| `clients`                    | `both`, `tui` or `desktop`                                                                                                  |
| `effect`                     | `immediate`, `new-terminals` or `restart`                                                                                   |
| `category`, `group`          | Settings-page placement ids                                                                                                 |
| `page`                       | Whether the settings page shows the key                                                                                     |

The file is generated from the Rust registry, which stays its authority; a `local-runtime` test
fails while it is stale and rewrites it under `ORCHBEE_REGENERATE_SETTING_KEYS=1`
([user settings](../../crates/local-runtime/README.md#published-key-file)). Never edit it by hand.

## Semantic events

`v1/workbench-events.schema.json` and its shared corpus define closed OBWP55/56 shapes for
connection-owned subscriptions, bounded waits, actual semantic/probe observations and explicit
history gaps. Rust and TypeScript additionally enforce encoded bytes, exact event/data/source
correspondence, filter conditions, full-width ordering and recursive layout admission. Optional
Client `splitRevision` preserves legacy shapes and supplies actual ratio-change evidence when
present. Runtime publication and cleanup belong to the [Windows event owner](../../apps/orchbee-server/docs/windows-events.md).

## Authority

Contract changes follow the repository [pre-release version rule](../../docs/ARCHITECTURE.md#data-boundaries).

[`v1/workbench.schema.json`](v1/workbench.schema.json) is the language-neutral authority for the
version-1 read-only Workbench projection kernel. The TypeScript binding in
`@orchbee/workbench-client-protocol` and the Rust binding in `orchbee-workbench-protocol` are
independent implementations. Neither binding may add accepted values, omit invariants, or redefine
field meaning.

Version 1 uses decoded JSON values governed by JSON Schema 2020-12. Every object is closed, every
collection and string is bounded, identities are typed non-zero 128-bit lowercase hexadecimal
strings, and revisions are canonical unsigned-64 decimal strings. A transport must reject an
encoded intent larger than 16 KiB or an encoded snapshot or delta larger than 1 MiB before JSON
decoding. The Workbench command extension below owns OBWP framing and duplicate-key rejection.
Authentication, authorization policy and transport lifecycle remain with the application owners.

Labels contain Unicode scalar values; unpaired UTF-16 surrogates are rejected. Protocol version
is the decoded numeric value 1, including JSON spellings 1.0 and 1e0; canonical encoding emits 1.

[`v1/workbench-conformance-v1.json`](v1/workbench-conformance-v1.json) is the contract-authored
cross-language oracle. Valid and invalid documents exercise strict parsing and semantic invariants;
transition cases exercise exact delta results and typed rejections. An implementation must consume
every case without rewriting the expected result from its own parser or reducer.

## Close extension

The schemas, canonical conformance corpus and independent Rust/TypeScript bindings implement
strict Close command, status and Resume grammar. The
[Close wire contract](#accepted-tab-close-wire-contract) defines this staged foundation's boundaries.
The [Server Close authority](../../apps/orchbee-server/docs/terminal-tab-close.md) owns lifecycle
behavior and the maintained Server/Worker finite models. The native model and runtime integration
remain pending; parser and model evidence do not establish working Close effects.

## Projection

A `workbench.snapshot` is a complete authorized product projection for one Session revision. It
contains:

- ordered Projects, global Directories and independent Workspaces with nullable Project membership;
- one Terminal Context for every Workspace, or one for each Area of Tabs of a Workspace that has a
  [layout](#areas-and-panel-contents), with zero Workspaces and zero Contexts allowed;
- ordered Tab groups and Tabs;
- complete binary Panel/Split topology for every Tab;
- the one content of every Panel: a terminal, with one primary and any number of child Terminal
  Presentations, or [a file](#areas-and-panel-contents); and
- an optional opaque Worker/Terminal binding for a Presentation, with an optional launched program
  and launch failure for that binding.

Each Directory carries its typed identity, exact Worker identity, and an absolute local-platform UTF-8 path.
A Directory that a remote node serves also carries optional `machine`, the machine of the Session's
own catalog whose node Worker `workerId` names; it is absent for a Directory on this computer. A
Tab carries optional `machine` while it places new terminals on a machine other than its
Workspace's, and a Presentation while its terminal runs on one: `local` for this computer, or a
machine of the Session's own catalog. Absent, either takes its Workspace's machine.
Each Workspace carries required nullable `projectId` and primary Directory references. Project
membership is optional organization; the primary Directory resolves in the global Directory pool.
The projection contains labels but no directory discovery or mutation policy, terminal content,
terminal lifecycle policy, Environment, Checkout, Worktree, Agent (except the one-shot
`agentNotResumed` and `agentStartFailure` and the `newConversation` and `conversationTitle` below), Launch Profile, Archive, SSH, lease, fence, Host epoch, attachment, or
persistence facts. It also contains no Client-local active location, active
Tab, focus, disclosure, selection, maximization, split weight, viewport, geometry, search, window,
DOM, React, or pixel state. A missing Presentation binding means only that this projection exposes
no attachable Terminal identity; a Client must not infer a lifecycle reason. An optional
`launchFailure` is the Server's committed fact that the terminal under the current binding never
started. It requires a binding, names the launched absolute executable or `null` for a
Worker-resolved default shell, and carries the closed `terminal-create-failed` reason; arguments,
environment and OS error text never enter it. When the Host reported that the terminal's directory
kept it from starting, the failure adds `cause`, one of `directory-missing`, `not-a-directory` and
`directory-inaccessible`, beside the absolute `directory` the creation was to start in; one never
appears without the other. A Server adds both only for a Client whose answer lists
`launch-failure-cause`, and drops them from every Snapshot, Delta and layout event for any other
Client. It is runtime-only: rebinding or checkpoint capture removes it, and Clients show the
failure instead of attaching. A restore that found a Presentation's saved directory unavailable
instead commits the `directory-unavailable` reason on the unbound Presentation, with a `null`
executable, the required absolute `directory` it waits for and an optional `agentResume` flag that
is true while a retained Agent conversation waits to resume there; it never carries `cause`, and
`terminal-create-failed` never carries `agentResume`. Clients show that directory with Retry, Start
in home folder and Close instead of a terminal. A restore that found a Presentation's terminal had
ended before the restart commits `ended-before-restart` on the unbound Presentation instead, with a
`null` executable, the `end` it ended with (`exited` with its `code`, `signaled` with its `signal`,
`unknown` or `failed`) and the absolute `directory` a new shell starts in, absent for the home
folder; it never carries `cause` or `agentResume`. A Server sends it only to a Client whose answer
lists `ended-before-restart`, and leaves the Presentation unbound without it for any other. Clients
show how it ended with Reopen and Close instead of a terminal. An optional `launchProgram` names the
program the current binding launches by the raw last component of its executable path, split at
either separator: at most 128 UTF-8 bytes without a path separator or C0 or C1 control character.
No directory, argument list or environment enters it, but the component is not parsed further: a
custom program whose executable field itself holds arguments, such as `nu -l`, publishes that whole
tail. The corpus pins the byte budget with 64 two-byte characters accepted and 65 refused, and
refuses a backslash and U+0085 as it refuses `/` and U+0007. The Server commits it in the same
revision as the binding, so a successful launch adds no revision of its own. It requires a binding and, like `launchFailure`, is runtime-only: it is replaced or removed with
the binding and never captured into a checkpoint. Its absence names no program.

An optional `agentNotResumed` is the Server's one-shot fact that it gave up resuming a retained
Agent conversation in the current binding's terminal after a restart and typed nothing: `at`, the
give-up's Unix milliseconds from 1 through 2^53 − 1, the provider-registry `providerId`, and the
closed `reason`, `prompt-unconfirmed` or `terminal-too-old`. It names no session. It requires a
binding, is runtime-only like `launchProgram`, and leaves only with its binding; no timer clears
it, so each fact costs one revision. Clients show each fact once while it is fresh, as the
[resume owner](../../apps/orchbee-server/docs/agent-session-resume.md#what-clients-show) defines.

An optional `agentStartFailure` is the Server's one-shot fact that the Agent start a Tab, split or
Workspace creation carried, or a `typed-start` Panel Agent action asked for in a terminal that
already ran, did not happen in the current binding's terminal: `at`, the Unix milliseconds the
Server found it, from 1 through 2^53 − 1, the startable `providerId` the creation or the action
named, and the closed `reason`, `not-found`, `exited`, `unsupported-shell`, `prompt-unconfirmed` or
`terminal-too-old`. Its `providerId` uses the same closed startable catalog as the creation's
`agentStart`, so this schema keeps its own copy of that enum. One that names `doubao` reaches only a
Client whose `client-server` answer lists `agent-provider-doubao`; a Server drops it from every
Snapshot, Delta and layout event for any other Client. It requires a binding and follows
`agentNotResumed` in everything else: runtime-only, gone with its binding, no timer, one revision per
fact, shown once while fresh, as the
[start delivery owner](../../apps/orchbee-server/docs/agent-start-delivery.md#what-clients-show)
defines.

An optional `newConversation` names the Agent a [draft's start](#agent-drafts) runs in the current
binding's terminal: `providerId`, the draft's startable provider. The Server commits it with the
binding the start commits and removes it in one revision when the Agent's run leaves the terminal,
and with the failure fact when the start does not happen, so it never stands beside
`agentStartFailure` or `launchFailure`; a start that goes back to its draft leaves with its binding.
While it stands, Clients name the Presentation, and the Tab and Panel it names, after a new
conversation with that Agent, ahead of any title its terminal reports and its `launchProgram`, as
the [Tab label rule](../../apps/orchbee/docs/native-tab-labels.md) orders them. A Server sends it
only to a Client whose answer lists `agent-new-conversation`; any other Client reads the
Presentation without it. It requires a binding and is runtime-only: gone with its binding, never
captured into a checkpoint, and not restored by a Server that adopts the terminal after a restart,
which names it as any terminal from then on.

An optional `conversationTitle` is the title of the conversation the Agent in the current binding's
terminal holds, as the Agent's own record on that terminal's machine has it: the title the Agent gave the
conversation where it gives one (Claude Code's custom title, its own title or summary, Codex's
thread name, Antigravity CLI's title file), else the first line of the person's first message that
is more than a slash command, trimmed and cut at 120 characters; a command Claude Code marks as one
is skipped with its arguments. It is one nonblank line of at most 512 UTF-8 bytes without a
control, line or paragraph separator, bidirectional control or byte-order mark; the schema bounds it
by characters and the Rust and TypeScript readers by bytes. It is present only while the Server can
tell the conversation of an Agent that runs in that terminal, or comes back there after a restart or
a `reopen`, and the conversation has a title: it is absent before the first message, while the
record cannot be read, and once the Agent has left the terminal. A conversation the Server cannot
read for a moment, or whose machine is out of reach, keeps its title; another conversation replaces it. Clients name the Presentation,
and the Tab and Panel it names, by it after a custom label and ahead of `newConversation`, a title
its terminal reports and its `launchProgram`, as the
[Tab label rule](../../apps/orchbee/docs/native-tab-labels.md) orders them, in conversation mode and
in terminal mode alike. Notifications and logs never carry it. A Server sends it only to a Client
whose answer lists `agent-conversation-title`; any other Client reads the Presentation without it.
It requires a binding and is runtime-only: the Server keeps only the title, in memory, never writes
it to a checkpoint, an Agent state record or a log, and reads it again from the Agent's files after
a restart. The [conversation title corpus](v1/workbench-conversation-title-conformance-v1.json)
holds its cases for every binding.

Project, Directory, Workspace, and Terminal Context arrays use ascending identity order. Directory
identities are unique across the Session projection, and a non-null Workspace reference resolves in
the global Directory pool. Tab groups and Tabs
retain their explicit product order. Pinned Tabs form one leading ungrouped prefix, and every Tab
group's members are contiguous. Every referenced context exists exactly once and every context is
referenced exactly once. Identity uniqueness, tree depth, node quantity, membership, and reference
invariants apply to the complete snapshot in addition to JSON Schema validation.

A Panel holds any number of child Presentations, within the encoded projection bound. Bindings
before 0.1.0-beta.28 refuse a Panel with more than 16, so a Server shows a Client whose
`client-server` handshake answer lacks `unbounded-child-terminals` each Panel with only its first
16 children, in snapshots and in the Terminal Contexts a delta upserts. The later children keep
running and show in every Client that lists the capability.

### Areas and Panel contents

A Panel holds exactly one content, and Panels only split a Tab: every file opens as a Tab of its
own. A Panel holding a terminal spells it as every binding reads a Panel: `primaryPresentation` and
`childPresentations`. Any other Panel spells its `content` instead, which is never a terminal: a
`file`, a `web` page as [Web pages](#web-pages) states, the `processes` page as
[Page of ports and processes](#page-of-ports-and-processes) states, or the `usage` page as
[Usage page](#usage-page) states. A `file` content holds its `contentId`, the `editor` text of 1 to 8 KiB that only the File Bar's
editors read, its `label`, the `machine` whose files it reads, which a move never changes, and the
`path` of the one file it shows, when it shows one. It holds `editor`, `path` or both: one that
[`tab.create-layout`](#identity-free-layout-materialization) placed by its path holds no `editor`
until a window names the view that opening that file from its File Bar shows, with
`content.file.update`. A file content's identity is unique among every
Presentation and content identity of the snapshot, and a terminal content is named by its primary
Presentation's identity.

A Workspace's optional `layout` holds its Areas: a `root` split tree of Areas of Tabs (`tabs`, which
name a Terminal Context), the Workspace's File Bar (`file-bar`, with its `areaId`) and `split`
nodes, at most 16 nodes deep, and the `floating` Areas, oldest first. Every Terminal Context the
layout names belongs to that Workspace alone, the File Bar appears exactly once, the split tree
holds at least one Area of Tabs, and the first of them is the Workspace's `terminalContextId`. A
Workspace has at most 256 Areas of Tabs. The Server keeps at most one floating Area, the Workspace's
[floating window](../../apps/orchbee-server/docs/workbench-authority.md#floating-window), which
holds Tabs; the shape still admits more, and a floating File Bar with the `side`, `left` or `right`,
it docks at, absent for the right, and the Server gathers such a layout as it reads one. A floating
Area of Tabs may carry `raised`, as one a command opens for every window to show does: the TUI shows
it as a window as it appears, where the GUI shows every floating window its person did not open as
picture in picture. Without a layout, a Workspace shows its one Area of Tabs with its File Bar on
its right. A Workspace the Server creates takes the File Bar side that
`appearance.file_bar.position` sets: on the left it comes with a layout,
on the right without one.

A Server sends `content` and `layout` only to a Client whose `client-server` handshake answer lists
`workbench-areas`. The [areas corpus](v1/workbench-areas-conformance-v1.json) holds their cases for
every binding.

### Web pages

A `web` content is a page that runs in Desktop on its `machine`, where `localhost` and LAN names
resolve and every request of the page leaves from. Its `contentId` is unique among every
Presentation and content identity, as a file content's is. It holds the `profile` whose logins it
uses; its `title`, which is empty while the page names none; the address it shows, `url`, an absolute
`http` or `https` one of printable ASCII, or in its place `fileUrl`, that of a file of its machine,
and neither for a new blank page; and, when a terminal or another page opened it, its `opener`,
`{kind: "terminal", presentationId}` or `{kind: "page", contentId}`, which may name what has closed
since. Its load state, marks and debug connection are volatile and never published here.

A `fileUrl` is `file:///`, the file's path from the root and an optional query and fragment, as a
browser serializes them: printable ASCII whose escapes are all valid, at most 8 KiB. It never names a
computer, since Windows hands the person's login to one it is asked for a file of, and it reads one
way only: its path holds no backslash, no escaped separator or control character and no `.` or `..`
segment, escaped or not. The [address corpus](v1/web-content-file-url-conformance-v1.json) holds the
addresses every binding admits and refuses, the path a person reads for one, and the addresses an
address field and `orchbee browser open` make of the text a person writes.

A `profile` is `{kind: "default"}`, the Session's Default profile; `{kind: "named", profileId}`, a
profile of the Session's catalog; or `{kind: "temporary", temporaryId}`, a Temporary instance that
the pages opened from it share, which no catalog lists and no checkpoint keeps. The catalog is the
navigation's `browserProfiles`, in identity order, each with its `profileId`, its `name` and, while
Desktop clears its logins on every machine, `deleting: true`, when no new page takes it. A name has
no control characters, line breaks or surrounding whitespace, differs from every other name of the
catalog in more than case, and is never `Default`, `Temporary`, `默认` or `临时` in any case. The
catalog lists every named profile a page uses.

A Server sends `web` contents and `browserProfiles` only to a Client whose `client-server` handshake
answer lists `workbench-web-pages`. A Client that lists `workbench-areas` without it reads each
Workspace without its pages: a Panel holding one leaves its split, a Tab left without a Panel leaves
with any Tab group only it held, and an Area of Tabs left without a Tab leaves the layout as an
emptied one does. The Server refuses that Client's closes of what holds a page. Releases offer
`workbench-web-pages` from 0.1.0-beta.36 on. The
[web pages corpus](v1/workbench-web-pages-conformance-v1.json) holds the cases for every binding.

A Server sends a page that shows a file only to a Client whose answer also lists
`workbench-local-pages`. One that lists `workbench-web-pages` alone reads the Workspace without that
page, as above, while it shows a file, and with it again once it shows the web. The
[local pages corpus](v1/workbench-local-pages-conformance-v1.json) holds the cases.

### Page of ports and processes

A `processes` content is the page that lists what runs in the Session's terminals. It holds its
`contentId`, unique among every Presentation and content identity, and the `view` it shows, `ports`
or `processes`. What the page lists is never published here: a window reads it with
[`workbench.processes`](#session-process-reads) while it shows the page. A Server sends the content
only to a Client whose `client-server` handshake answer lists `workbench-processes`; one that lists
`workbench-areas` without it reads each Workspace without the page, as a Client without
`workbench-web-pages` reads one without its web pages. The
[content corpus](v1/workbench-processes-content-conformance-v1.json) holds its cases for every
binding.

### Usage page

A `usage` content is the page of what the Agents on the Session's machines used. It holds only its
`contentId`, unique among every Presentation and content identity. What the page shows is never
published here: a window asks for it with [`workbench.usage`](#session-usage-reads) while it shows
the page. A Server sends the content only to a Client whose `client-server` handshake answer lists
`workbench-usage`; one that lists `workbench-areas` without it reads each Workspace without the page,
as a Client without `workbench-web-pages` reads one without its web pages. The
[content corpus](v1/workbench-usage-content-conformance-v1.json) holds its cases for every binding.

### Workspace display order

Workspace move commands use a nonempty unique list of at most 1024 Workspace IDs for block input and reordered output. Dedicated request/result limits are 48 KiB; other commands retain their existing limits. The complete reordered output carries the committed revision. An unchanged move uses the existing `unchanged` outcome. The optional block before-target accepts omission or null; a target within the source block is rejected before mutation.

Navigation optionally carries `workspaceOrder`, bounded to 1024 Workspace identities. Absent or
empty means the global Workspace identity order. A nonempty order is an exact permutation
of all Workspace identities in that navigation: duplicates, missing members and foreign identities
are invalid. This invariant applies to a complete navigation replacement as well as a snapshot.
The Projects, Directories and Workspace membership arrays retain their canonical identity order;
display order never changes ownership, Directory references or terminal bindings. Filtered views
preserve the corresponding subsequence. Client-local selected identities remain Client-owned.

The native ordering authority appends newly created Workspaces to an explicit order and removes
closed identities. Version-1 private checkpoints require a complete explicit order. All
participants use one compatible cohort; incompatible strict decoders must never discard fields as
a repair.

## Intent and delta

`workbench.snapshot.read` requests the complete authorized projection. The original projection
document union still admits only this intent, snapshots and deltas. Workbench command request/result
envelopes are a separate additive contract; neither contract defines command-line grammar.

A `workbench.delta` names one exact Session, base revision, greater result revision, and an unordered
atomic set of aggregate changes. A change may replace complete navigation, upsert one complete
Terminal Context, or remove one complete Terminal Context. At most one navigation replacement and
one change for each Terminal Context identity are allowed. An empty change set may advance the
projection revision when authorized Session facts changed outside this projection.

`apply_workbench_delta` in `crates/workbench-protocol` performs these steps without side effects:

1. reject a Session mismatch, base-revision mismatch, or non-increasing result revision;
2. reject duplicate navigation or Terminal Context targets;
3. stage every aggregate replacement and sort Terminal Contexts by identity;
4. validate the complete candidate snapshot; and
5. return the complete next snapshot only after every check succeeds.

Any rejection leaves the caller's snapshot unchanged. Recovery obtains a complete snapshot; this
slice defines no replay buffer, retry, persistence, or transport request.

## Commands and OBWP

[`v1/workbench-command.schema.json`](v1/workbench-command.schema.json) owns strict Workbench
requests and results. [`v1/workbench-command-conformance-v1.json`](v1/workbench-command-conformance-v1.json)
is their shared Rust/TypeScript oracle; raw duplicate-key cases additionally exercise the Rust wire
parser. TypeScript validates decoded values; its transport must reject duplicate keys before decoding.

`workbench.command` carries protocolVersion, requestId, sessionId, expectedRevision and one action:
project.create, project.rename, workspace.create, workspace.rename,
workspace.primary-directory.accept, tab.rename, tab.create, panel.split, tab.move, tabs.configure, tab.close,
panel.close or panel.move. Labels retain exact text,
including whitespace, within the existing label bound. New product identities are Server-owned,
except that `project.create` may carry the `projectId` another Session's Project has, so both
Sessions name the same Project: only a random-form identity (first digit `8` to `f`), sent only to
a Server whose `client-server` handshake answer lists `project-identity`, and answered `unchanged`
when the Session already has it. Its cases live in the
[Project identity corpus](v1/workbench-command-project-identity-conformance-v1.json), which both
command bindings check, so the sealed command corpus keeps its bytes; the
[checkpoint owner](../../apps/orchbee-server/docs/workbench-checkpoint.md#project-identities) owns
how a Session draws Project identities.
`workbench.command.result` correlates project-created, workspace-created,
workspace-primary-directory-accepted, renamed, unchanged,
tab-create-pending, tab-created, panel-split-pending, panel-split-created, tab-moved, tabs-configured,
tab-close-accepted, panel-close-accepted, panel-moved, rejected, denied or unavailable outcomes. Revision and created identities occur only in the variants
that declare them. Denied results disclose neither. `workbench.snapshot.result` contains available
with a complete nested `workbench.snapshot`, denied, or unavailable. The schema owns closed reasons;
the [Server authority](../../apps/orchbee-server/docs/workbench-authority.md) owns decision precedence,
atomic commitment, authorization and its bounded process-local ledger. No automatic replay is implied.

Conditional `workspace.close-if-idle {workspaceId}`, `project.dissolve-if-idle {projectId}`,
`tab.close-if-idle {terminalContextId, tabId}` and `panel.close-if-idle {terminalContextId, tabId,
panelId, presentationId?}` are separate strict action shapes with the same envelope and existing accepted receipts.
`confirmation-required` is a definite no-effect rejection reason. The shared command corpus
includes every kind and rejects caller idle assertions or omitted identities; legacy action
cases remain unchanged. The [Server conditional owner](../../apps/orchbee-server/docs/terminal-tab-close.md#conditional-idle-admission)
defines complete-scope proof and the atomic effect fence. Schema acceptance alone cannot prove
runtime absence, authorize an unconditional follow-up or establish real interaction behavior.

`panel.restore-terminal {terminalContextId, tabId, panelId, presentationId, directory}` starts a
Presentation held with `directory-unavailable` or `ended-before-restart`, in the `saved` directory
again or at `home`. The
Server decides it against the current hold rather than the expected revision: it answers
`panel-terminal-created` with the launch outcome, `unavailable/directory-unavailable` while the
saved directory is still missing, or `rejected/panel-unavailable` once the Presentation is no
longer held there. The [checkpoint owner](../../apps/orchbee-server/docs/workbench-checkpoint.md#held-restore)
defines what the hold retains and what each choice drops.

`tabs.configure` requires an exact context and a closed group/pin operation. A `tabs-configured`
result contains the committed revision and a required-null `groupId`, except that creation returns
the newly allocated identity. The command corpus validates those shapes; the separate
[Tab configuration corpus](v1/tab-configuration-conformance-v1.json) compares canonical order and
metadata transitions in Rust and the GUI model. The [native group contract](../../apps/orchbee/docs/native-tab-groups.md)
owns runtime integration and matched-cohort compatibility.
Selected-set configuration rejects empty, duplicate and more than 256 Tab IDs. The shared
corpus also covers selected members in canonical order and individual moves across expanded or
collapsed group boundaries; the collapse hint is command input, not canonical metadata.

`workbench.publication.read` carries protocolVersion, requestId and the caller's committed
`knownRevision`. `workbench.publication.result` correlates `current` with the still-current
revision, `published` with one through 64 ordered committed publications (each a complete
`workbench.snapshot` or `workbench.delta`), `denied`, or `unavailable`. Applying the ordered
publications to a snapshot at `knownRevision` reproduces the committed projection. When a Server
journal cannot connect `knownRevision` to its oldest retained publication, it may answer
`published` with one complete snapshot as the boundary publication. Denied and unavailable
disclose no revision or content.

OBWP uses a 12-byte header: magic `OBWP`, big-endian u16 version 1, big-endian u16 kind,
and big-endian u32 payload length. Kinds 1/2/9 are snapshot.read/command/publication.read
requests; kinds 3/4/10 are snapshot.result/command.result/publication.result responses. JSON kind
must match the header. Readers reject the wrong
version, direction, kind or payload bound before body allocation. Ordinary requests and command
results are at most 16 KiB. Launch requests (`workspace.launch`, `tab.create`, `panel.split`,
`panel.create-terminal` and `panel.start-agent-draft`) use a 384 KiB bound, and a Panel Agent request
with an `interface-act` a 640 KiB one; other extensions retain their dedicated bounds.
Raw snapshot and publication results are at most 1 MiB + 1,024 bytes, and each
published document retains its standalone canonical bound. The complete nested snapshot
is additionally limited to 1 MiB in canonical JSON; whitespace and alternate escapes inside the
envelope count toward the raw outer bound. Standalone snapshots retain their raw 1 MiB bound.
A valid record leaves following records unread; EOF truncation fails.
The Rust binding supplies Read/Write codecs without owning sockets, timeouts, admission or retry.
OBCS remains the separate terminal protocol, and OBLC admission precedes either application carrier.

## Workspace primary Directory contract

`workspace.primary-directory.accept` carries exactly `workspaceId` and `path`.
`path` is absolute local-platform UTF-8 text from 1 through 4,096 encoded bytes with no NUL; its spelling is
preserved. The Client supplies no Directory or Worker identity. A successful
`workspace-primary-directory-accepted` outcome carries the committed `revision`, Server-allocated
`directoryId`, and selected `workerId`.

The projection represents the atomic result by appending one ordered
`Directory { directoryId, workerId, path }` to the Session pool and selecting it through the Workspace's
required nullable `primaryDirectoryId`. The Session pool is bounded independently of Project membership.
Directory identities are unique across the Session projection; a Workspace reference must resolve in
that pool. Missing required nullable fields, dangling references, duplicate or
unordered Directory identities, invalid paths, unknown fields, and collection overflow are invalid.

The rejection reason domain adds `workspace-directory-unavailable` and
`workspace-directory-conflict`; the command-unavailable domain adds `directory-unavailable` and the
Worker-named causes `directory-missing`, `not-a-directory` and `directory-inaccessible`.
The [Server Directory authority](../../apps/orchbee-server/docs/workspace-terminal-directory.md)
owns authorization, Worker validation, set-once/empty-context admission, atomic commit, replay and
runtime behavior. These schema and binding contracts neither validate the filesystem nor select a
Worker.

## Canonical Tab rename contract

`tab.rename` carries exactly `terminalContextId`, `tabId`, and `label`. The label is nonempty,
bounded to 512 Unicode code points, and retained exactly, including whitespace. The Server first
resolves the named Terminal Context and then the Tab inside that context. An unavailable context is
`terminal-context-unavailable`; a missing Tab, including a Tab identity from another context, is
`tab-unavailable`.

A changed label returns `renamed` at the next revision. Equal text returns `unchanged` at the current
revision. The operation changes only `Tab.label`: `Presentation.label`, every identity, ordering,
topology, binding, terminal state, and the Server identity cursor remain exact. It allocates no
identity, launches no Worker effect, and requires only the ordinary Workbench mutation grant.

The request fingerprint contains expected revision, context, Tab, and exact label. An exact retained
replay returns its original result and result revision even after later mutations; changed content
under the same request identity is `request-identity-conflict`. A rename may commit while the target's
`tab.create` result is pending. Later create completion settles only that retained create result and
does not change the projection or either label.

### Tab rename refinement record

| Field                   | Contract                                                                                                                                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem and scope       | Independently implemented boundaries need one canonical semantic rename that cannot change terminal identity or presentation provenance. This record admits the unpublished wire meaning; the Server authority owns authorization, replay, capacity, and commit.       |
| Inputs and trust        | Untrusted bounded JSON carrying exact Session, request identity, expected revision, Terminal Context, Tab, and label. Decoded values have no authority before validation and Server admission.                                                                         |
| Data and ownership      | The schema owns closed fields and `tab-unavailable`; the Server owns the canonical projection, revision, and ledger. The target `Tab.label` is the only mutable product fact.                                                                                          |
| Outputs and decisions   | `renamed`, `unchanged`, or an existing typed denied/rejected/unavailable result. Context resolution precedes Tab resolution; no result supplies a new identity or terminal outcome.                                                                                    |
| Model and transitions   | One synchronous pure projection transition or no-op. Exact replay uses the retained fingerprint/result revision. Pending create settlement is independent and cannot rewrite the projection.                                                                           |
| Invariants              | Only the target `Tab.label` may differ after commit; `Presentation.label`, order, topology, binding, terminal state, all identities, and cursor remain exact. A changed rename advances exactly one revision; equal text advances none.                                |
| Dependencies            | Existing OBWP framing, Workbench label/identity validation, and the pure Server Workbench grant. No Worker, Host, OBCS, terminal-create grant, clock, entropy, persistence, retry, renderer, or selection authority enters this operation.                             |
| Verification and limits | Shared Rust/TypeScript corpus and codec tests establish wire agreement. Server stateful tests, bounded concurrency/replay models, projection tests, and a create/rename/completion process witness establish runtime refinement within one process and bounded ledger. |

## Workspace Tab creation contract

`tab.create` requires `terminalContextId`, `label` and `geometry`, with optional `automaticLabel`,
launch/profile/options fields described below, and `placement`. The context must be an admitted configured local Workspace Terminal Context. Omitted/null placement retains the
ordinary ungrouped/unpinned append. Closed placements are `{ kind: "in-group", groupId }`,
`{ kind: "new-group" }`, `{ kind: "after-tab", tabId }` and `{ kind: "duplicate", tabId }`; selectors are exact existing identities
in that context, never labels. New-group placement creates an unnamed grey group and prunes empty
groups atomically. Group capacity is measured after cleanup. `after-tab` creates an unpinned Tab at
the exact target index + 1 with its group, under the existing revision CAS. Placement inside the
pinned prefix returns `tab-move-order-conflict` before allocation; its last boundary is admitted.

Every route creates one root Panel and bound primary Presentation with no children and fresh
Server-owned Tab/Panel/Presentation identities and a fresh Terminal binding on the selected Worker. Duplicate inserts immediately
after its source, copying raw Tab label, automatic/fixed mode, pin and group metadata; its source
label overrides submitted label for both new Tab and Presentation. Other routes use the submitted
label and mode. No live tree, terminal state or source directory is cloned. Client selection is not
wire state. The [native group owner](../../apps/orchbee/docs/native-tab-groups.md#terminal-creation-and-duplication)
defines placement, receipt checks and recovery. `WorkbenchTabGroupLabel`/`tabGroupLabel` admit
0–512 Unicode scalar values; other labels retain their nonempty bound. Command corpus and
`tab-creation-conformance-v1.json` cover this matched-cohort extension.

The independent `WorkbenchTerminalGeometry` value contains `columns`, `rows`, `cellPixelWidth`,
and `cellPixelHeight`. Each is a decoded finite integer in 1..4096, including equivalent integral
decimal/exponent JSON spellings — except the cell-pixel pair, which ranges 0..4096 and must be
either both positive (pixels known) or both zero (pixels unknown); a mixed pair is invalid.
Canonical encoding emits integer tokens. Semantic validation also
requires `columns*rows <= 262144`, `columns*cellPixelWidth <= 65535`, and
`rows*cellPixelHeight <= 65535`. JSON Schema owns scalar bounds and closed shape; the bindings own
these three products, documented by the schema comment and semantic corpus cases. OBWP owns this
value independently of OBCS; a runtime adapter must check conversion parity without a protocol dependency.

Both committed outcomes carry exactly `revision`, `terminalContextId`, `tabId`, `panelId`, and
`presentationId`. `tab-create-pending` means membership and the exact logical binding are committed,
but terminal completion remains pending. `tab-created` additionally carries a closed
`terminalOutcome`:

| Kind              | Fields and meaning                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `started`         | `geometry`, exactly the accepted requested geometry.                                                      |
| `unavailable`     | `reason`: `terminal-runtime-unavailable` or `server-busy`.                                                |
| `failed`          | `reason`: `terminal-create-failed`.                                                                       |
| `outcome-unknown` | No additional fields; completion cannot be established.                                                   |
| `held`            | No additional fields; an [Agent draft](#agent-drafts) creation holds its Presentation without a terminal. |

Every committed variant retains the same structural identities and binding. An unavailable,
failed, or unknown terminal outcome does not roll membership back or authorize another launch.
An equal replay during pending completion returns the fixed pending tuple; an equal settled replay
returns the retained final result. Neither dispatches a second effect. Process-local admission,
retirement, ledger reservation and response-delivery ordering belong to the Server authority.

Top-level `denied`, `rejected`, and `unavailable` commit no new Tab for a new request identity.
`WorkbenchRejectionReason` additionally admits `terminal-context-unavailable` and `tab-unavailable`.
The reason domains are separate: `WorkbenchCommandUnavailableReason` admits `request-ledger-full`,
`no-compatible-worker`, `server-busy`, `terminal-limit-reached`, `machine-disconnected`, `service-unavailable`, `terminal-busy`, and `terminal-runtime-unavailable`;
a Server answers `terminal-limit-reached` to a Tab or Panel creation refused because the Session
already holds its bound of terminals, and only to a Client whose `client-server` handshake answer
lists that capability; any other Client reads `server-busy`. Its case lives in the
[terminal-limit corpus](v1/workbench-command-terminal-limit-reached-conformance-v1.json), which the
Rust and TypeScript command bindings also check, so the sealed command corpus keeps its bytes;
a Server answers `machine-disconnected` to a Workspace launch, Tab or Panel creation refused because
a person disconnected the machine whose remote node would run its terminal, and only to a Client
whose `client-server` handshake answer lists that capability; any other Client reads
`no-compatible-worker`. Its case lives in the
[machine-disconnected corpus](v1/workbench-command-machine-disconnected-conformance-v1.json), which
both command bindings check;
`WorkbenchSnapshotUnavailableReason` admits only `service-unavailable`;
`WorkbenchTerminalUnavailableReason` and `WorkbenchTerminalFailureReason` own the nested reasons above.
The action union is named `WorkbenchAction` in both language bindings. The existing four actions
retain their exact spelling and behavior.

### Contract refinement record

| Field                   | Contract                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem and scope       | Independently implemented Rust and TypeScript boundaries must agree on one shared terminal-Tab intent and distinguish a committed membership from terminal completion. This record admits contract types, schema, corpus and codecs; it does not establish a working Server command or Client interaction.                                                                                                              |
| Inputs and trust        | Untrusted bounded JSON or framed bytes; decoded identities, labels, revision and geometry have no authority until validation. Required fields have no default or inferred absence value.                                                                                                                                                                                                                                |
| Data and ownership      | The schema owns closed wire variants and field meaning. Each binding independently validates them. Runtime owners alone authorize commands, allocate identities, commit membership, dispatch Worker effects and select a Client-local Tab.                                                                                                                                                                              |
| Outputs and decisions   | A complete typed request/result or rejection. Decisions cover shape, direction, kind, identity, numeric value, geometry products, labels, encoded limits and the action-specific pending/final variants. Parsing and serialization have no business effects.                                                                                                                                                            |
| Model and transitions   | A pure parser/validator/encoder; no local business state transition. Pending and final are semantic result values. The Server state machine owns the transition between them, exact replay and bounded retention.                                                                                                                                                                                                       |
| Invariants              | Closed fields and reasons; exact text and typed identity domains; equivalent decoded numbers; unchanged framing/byte limits; committed failure retains membership; no implicit new request or effect.                                                                                                                                                                                                                   |
| Dependencies            | Existing JSON/serde and TypeScript Zod boundaries plus bounded Read/Write codecs. No OBCS dependency, process, socket, clock, permission, retry or renderer capability enters the contract.                                                                                                                                                                                                                             |
| Verification and limits | The contract-authored corpus drives independent Rust/TypeScript acceptance and rejection, including raw numeric spellings, duplicate keys at the wire boundary, schema-versus-semantic geometry failures, every result variant and exact canonical round trips. Geometry conversion parity and action/result correlation additionally require runtime adapter tests; corpus agreement alone proves no runtime behavior. |

These Tab extensions remain local and unpublished. Schema, corpus, Rust/TypeScript bindings and consuming
runtime binaries move together in one activation cohort; OBWP stays version 1. Old closed decoders
reject the additive action/results. Rollback restores the whole source/runtime cohort together;
there is no mixed-version rollout, public compatibility promise, durable migration or replay recovery.

## Accepted Tab move contract

The local unpublished Move extension is implemented in the schema, corpus, both bindings and Server.
Native Workspace Client interaction is integrated with bounded Linux cohort evidence in the
[Workbench Client runtime contract](../../apps/orchbee/docs/workbench-client-runtime.md).
It uses the existing OBWP v1 command envelope and navigation-mutation grant.
The action is `tab.move { terminalContextId, tabId, direction }`, where direction is exactly
`previous | next | first | last`. Previous/next swap with one adjacent Tab without wrapping;
first/last move the complete Tab to that boundary. A singleton or target already at the requested
boundary yields existing `Unchanged { revision }`. An actual permutation yields
`TabMoved { revision, terminalContextId, tabId }` (wire outcome `tab-moved`) with exactly one
revision advance. No new product/terminal identity or terminal/viewer effect is permitted.

Existing `TabUnavailable` / `tab-unavailable` identifies an absent target only after the exact Workspace context and complete supported layout pass. Workspace Move requires neither a Directory nor a live Worker. Unsupported schema-valid
native layout is internal divergence, not a product rejection. Full validated command equality,
including Session, expected revision, context, Tab and direction, is the replay fingerprint.
Retained exact replay returns the fixed original result/revision; same-ID changed content conflicts.
[Server precedence and commit](../../apps/orchbee-server/docs/workbench-authority.md#accepted-canonical-tab-move-model)
own authorization, retirement, capacity and publication. The strict corpus covers each direction
and malformed/extra fields in both language bindings. Consuming adapters separately validate
request/result correlation and action compatibility.
This extension activates and rolls back with both binaries and both
bindings in one unpublished cohort, with no old-action alias or mixed-version compatibility.

## Accepted Panel Move wire contract

`panel.move { terminalContextId, tabId, panelId, targetPanelId, direction }` relocates one leaf
Panel inside its Tab, where direction is exactly `above | below | left | right` — the same
`WorkbenchPanelSplitDirection` grammar `panel.split` uses. Above/left insert the source leaf before
the target leaf under a fresh vertical/horizontal Split; below/right insert it after. A move that
names the same leaf twice, or whose placement is already satisfied because the pair are the direct
children of a matching-orientation Split in the implied order, yields existing
`Unchanged { revision }`. A committed relocation yields
`PanelMoved { revision, terminalContextId, tabId, panelId, targetPanelId }` (wire outcome
`panel-moved`) with exactly one revision advance. The source leaf keeps its complete Panel node —
identity, Presentations and binding — and the fresh Split is the only new structure: one fresh
Split identity plus two fresh Slot identities, while the source's vacated parent Split collapses
into the sibling subtree. No terminal or viewer effect is permitted. A source or target leaf
absent from the named Tab is `PanelUnavailable`; a missing Tab is `TabUnavailable`; an unknown
context is `TerminalContextUnavailable`. Server precedence, replay retention, identity allocation
and publication follow the shared command rules; the strict corpus covers each direction, the
no-op and malformed/extra fields in both language bindings.

## Accepted Tab Close wire contract

The [Server Close contract](../../apps/orchbee-server/docs/terminal-tab-close.md) owns lifecycle
admission, immutable acceptance, status, explicit Resume and publication. Its strict wire projection
is staged independently of Server/Worker/native runtime activation. `tab.close` adds only
`terminalContextId` and `tabId` to the action; `panel.close` additionally carries `panelId`, and an optional `presentationId` that narrows it to
one child terminal of that Panel.
`tab-close-accepted` carries `closeRequestId`,
`terminalContextId`, `tabId`, and `acceptedRevision`; `panel-close-accepted` echoes the same fields
plus `panelId`. Aliases retain the primary operation's
original admitted revision, which is not a membership-removal revision. The leaf-scoped operation
shares the same retained Close record and `workbench.tab-close.resume` control, whose wire shape
carries no `panelId`. `workbench.tab-close.read` answers only with a close of the whole Tab, so a
leaf-scoped close is read by its operation through
[retained close identity lookup](../../crates/workbench-protocol/README.md#retained-close-identity-lookup).

The effect-free `workbench.tab-close.read` and explicit `workbench.tab-close.resume` requests,
their results, every status and reason, and the required target echoes follow that owning record.
All objects remain closed. `attemptGeneration` and `expectedAttemptGeneration` share one
`WorkbenchTabCloseAttemptGeneration` domain, distinct from revision, with canonical decimal text
in `1..=18446744073709551615`. Increment is checked; zero, overflow and noncanonical text fail.
OutcomeUnknown phase is exactly `terminate | force | dispose`; Closing phase is separately
`queued | waiting-grace | waiting-outcome | disposing`.

OBWP preserves kinds 1/2/3/4 and adds 5 for Close read, 6 for Close read result, 7 for Resume,
and 8 for Resume result. Kinds 5..8 retain the 16 KiB encoded limit and exact direction/kind checks;
only snapshot result retains its larger bound. Version 1 and the unpublished cohort rollout remain.

Command Unavailable additionally admits `terminal-busy` and `terminal-runtime-unavailable`.
The canonical case `command-uses-terminal-unavailable-reason` is valid under this intentional
unpublished grammar expansion. Other prior oracle verdicts remain unchanged. Parsing validates
syntax; consuming Move/Create adapters must still reject action-inappropriate reasons and results.
Canonical fixtures and independent bindings establish grammar agreement, not lifecycle effects,
replay immutability, authorization, state transitions or eventual cleanup.

## Tab set Close wire contract

[`workbench-tab-set-close.schema.json`](v1/workbench-tab-set-close.schema.json) owns `workbench.tab-set-close` and its result, OBWP kinds 67/68. Requests retain the 16 KiB intent cap; results have an independent 1 MiB pre-allocation cap. Start names one terminal context, 1–256 distinct Tabs in its current order, the expected revision and an `if-idle` or `confirmed` condition; Read names only the operation ID. Available replies echo the context and condition and carry 1–256 frozen members with a required-nullable child Close record and an `absent` flag for a Tab already gone at its turn. `confirmation-required` (if-idle Start only) and `rejected` retain nothing; Start's optional `leaveConfirmed` and the rejection `page-unsaved` follow [Web page commands](#web-page-commands). Existing Close owns child status and generation definitions. Bindings enforce unique members and child IDs, a finished-member prefix before any later child or absence, and Closed only when every member is closed or absent; there is no set-level Resume. The [shared corpus](v1/workbench-tab-set-close-conformance-v1.json) covers Rust, TypeScript and structural schema validation. The [Server Close contract](../../apps/orchbee-server/docs/terminal-tab-close.md) owns admission, evidence, sequencing and publication.

## Tab duplication wire contract

[`workbench-tab-duplicate.schema.json`](v1/workbench-tab-duplicate.schema.json) owns `workbench.tab-duplicate` and its result, OBWP kinds 69/70. Requests retain the 16 KiB intent cap; results have an independent 256 KiB pre-allocation cap. Start names one terminal context, 1–256 distinct Tabs in its current order, the expected revision and the terminal geometry every copy starts at; Read names only the operation ID. Available replies echo the context and carry 1–256 members with a required-nullable copy: its Tab ID, the revision that published its latest fact and a required-nullable terminal outcome. `rejected` retains nothing. Existing Tab creation owns the geometry and terminal outcome definitions. Bindings enforce unique members, copy Tab IDs unique and distinct from every member, a prefix of members whose copy started before any later copy, and Duplicated only when every copy started; there is no Cancel or Resume. The [shared corpus](v1/workbench-tab-duplicate-conformance-v1.json) covers Rust, TypeScript and structural schema validation. The [Server duplication contract](../../apps/orchbee-server/docs/workbench-authority.md#tab-duplication-operation) owns admission, sequencing and publication.

[`workbench-session-stop.schema.json`](v1/workbench-session-stop.schema.json) owns `workbench.session-stop` and its result, OBWP kinds 73/74, both under the 16 KiB intent cap. The request carries `sessionId` and `stopId`, a nonzero 32-digit lowercase hexadecimal identity that `operation status` reads the stop under. Outcomes are `recorded`, `busy`, `unmanaged`, `denied` and `rejected` (`session-mismatch`); none carries data, and only `recorded` holds a stop. The [shared corpus](v1/workbench-session-stop-conformance-v1.json) covers Rust, TypeScript and structural schema validation. The [Server](../../apps/orchbee-server/README.md#managed-windows-session-shutdown) owns admission and the stop itself.

[`workbench-update-check.schema.json`](v1/workbench-update-check.schema.json) owns `workbench.update-check` and its result, OBWP kinds 79/80, both under the 16 KiB intent cap. The request carries `sessionId`, an `action`, `start`, `read` or `check`, and an optional `phases: true` and `available: true`. Outcomes are `checking`, `downloading` with the release `version`, `receivedBytes` and `totalBytes`, `installing` with the `version`, `finished` with a `result` (`up-to-date`, `installed`, `available`, `failed`, `check-failed`, `download-failed` or `install-failed`), `idle`, `unavailable`, `denied` and `rejected` (`session-mismatch`); only `downloading`, `installing`, `finished` and `rejected` carry data. The result may carry `available`, a newer release version this computer has not downloaded, beside any outcome. A Server that serves the request lists the `update-check` capability in its `client-server` handshake answer, and lists `update-phases` when it reads `phases` and answers `downloading`, `installing` and the phased failures only to a request that carries it; a Client sends `phases` only to such a Server. It lists `update-available` when it also reads `check` and `available`, and answers the `available` version and result only to a request that carries it; a Client sends either only to such a Server. The shared corpora, [update check](v1/workbench-update-check-conformance-v1.json), [phases](v1/workbench-update-phases-conformance-v1.json) and [available](v1/workbench-update-available-conformance-v1.json), cover Rust, TypeScript and structural schema validation. The [Server](../../apps/orchbee-server/README.md#automatic-update-schedule) owns the job.

## Limits

| Value                     | Version-1 limit                     |
| ------------------------- | ----------------------------------- |
| Encoded read intent       | 16 KiB                              |
| Encoded snapshot or delta | 1 MiB                               |
| Product label             | 512 Unicode code points             |
| Projects                  | 256 per snapshot                    |
| Directories               | 65,536 per snapshot                 |
| Directory path            | 4,096 encoded UTF-8 bytes           |
| Workspaces                | 1,024 per snapshot; 256 per Project |
| Terminal Contexts         | 4,096 per snapshot                  |
| Areas of Tabs             | 256 per Workspace                   |
| Area split depth          | 16 nodes from a layout root         |
| File content editor text  | 8 KiB of UTF-8                      |
| Web content address       | 8 KiB                               |
| Web content title         | 512 Unicode code points             |
| Browser profiles          | 64 per snapshot                     |
| Browser profile name      | 128 bytes of UTF-8                  |
| Tab groups                | 64 per Terminal Context             |
| Tabs                      | 256 per Terminal Context            |
| Panel/Split depth         | 16 nodes from a Tab root            |
| Panel/Split nodes         | 4,096 per Terminal Context          |
| Delta changes             | 1,024 per delta                     |

## Verification

Run from the repository root:

```sh
pnpm --filter @orchbee/workbench-client-protocol test
cargo test -p orchbee-workbench-protocol --locked
pnpm verify
```

These checks prove schema/binding conformance and the pure delta refinement only. They do not prove
a Server, transport, authorization policy, persistence model, renderer, CLI command, or mobile
implementation.

## Native Windows path refinement

Absolute wire paths accept a POSIX leading slash or an ASCII drive letter followed by `:` and `/` or `\`, optionally prefixed by `\\?\` for a Windows verbatim drive path. This lexical rule is independent of the decoder platform; bytes are preserved without expansion or normalization. Backslash-rooted, drive-relative, UNC, and device paths are not admitted by this Windows increment. Existing byte bounds and NUL/Unicode validation remain unchanged. The execution owner still validates the path against its local filesystem before effects.

## Retained Worktree operations

[`workbench-worktree.schema.json`](v1/workbench-worktree.schema.json) owns the separate `workbench.worktree.operation` request and `workbench.worktree.operation.result` reply. OBWP kinds 19/20 carry these directions with independent 384 KiB pre-allocation bounds. Operation IDs remain distinct from exchange request IDs; Start retains optional requested Project membership and intent, Read observes, and Resume fences the prior attempt (1–64). Outcomes preserve Git facts and Workspace disposition independently, including closed-before-remove failures. A Remove intent's optional `leaveConfirmed` and the unavailable reason `page-unsaved` follow [Web page commands](#web-page-commands). A progress's `files`, the `done` and `total` files a pending step writes or deletes, and the failure `file-in-use`, with the nullable `path` below the checkout and `program` that keeps it open, go only to a Client whose `client-server` handshake lists the [`worktree-progress` capability](../connection/README.md#generation-registry); the [progress corpus](v1/workbench-worktree-progress-conformance-v1.json) covers them. The [shared corpus](v1/workbench-worktree-conformance-v1.json) is consumed by both Rust and TypeScript, with structural JSON Schema checks and explicit semantic byte/cross-field checks. These wire contracts do not themselves grant mutation authority or imply Desktop support. Runtime and CLI lifecycle belong to the [Windows Worktree owner](../../apps/orchbee/docs/windows-worktrees.md). What an operation on several repositories adds is under [Repositories in reach](#repositories-in-reach).

## Source-based Worktree queries

[`workbench-worktree-query.schema.json`](v1/workbench-worktree-query.schema.json) owns `workbench.worktree.query` and its result, OBWP kinds 21/22. Requests retain the 16 KiB intent cap; responses have a separate 32 KiB pre-allocation cap. Workspace, `workspace-directory` or literal directory sources need no mutation operation. Results include Git checkout facts and zero or more canonical Workspace associations. Required nullable source/exit-status fields, strict closed failure variants, UTF-8 path/reference bounds, unique checkout/Workspace identities and source/root/linked relationships are enforced by Rust and TypeScript. Both consume the [shared query corpus](v1/workbench-worktree-query-conformance-v1.json); JSON Schema covers structural constraints while bindings also enforce byte bounds and cross-entry relationships. Runtime behavior belongs to the [Windows Worktree owner](../../apps/orchbee/docs/windows-worktrees.md).

## Repositories in reach

[`workbench-repositories.schema.json`](v1/workbench-repositories.schema.json) owns
`workbench.repositories` and its `.result`, OBWP kinds 101/102: the repositories a new branch can be
made in and the branches that can be opened, from where a Workspace, a Project or a folder stands. It
changes and fetches nothing. A Client sends it, and everything below, only to a Server whose
`client-server` answer lists the [`worktree-sets` capability](../connection/README.md#generation-registry).

The work on one feature often needs several repositories. It stays one Workspace, whose folder holds a
worktree of each repository under the repository's own name, all on the same branch. That folder needs
no record: the Server finds from the folder itself, each time, that it holds nothing but worktrees, so
a set made by hand, by an Agent or by another Client is the same thing as one made here, and nothing
can disagree with the disk.

- A Create intent's `repositories` names them, and its `path` is then the folder. The operation makes
  all of them or none; the worktrees already there on that branch count as made, which is how a
  repository is added later.
- A Remove intent's `members` names the worktrees to delete, each with its own `deleteBranch`, because
  a branch may be merged in one repository and not in the other.
- A Delete intent names a folder of worktrees that no Workspace has, as one that has closed leaves
  it, and its `members` where it holds several. It names no source, and its Start no Project.
- A progress names the `repository` it is at, and the results carry every checkout.
- [Removal facts](#worktree-removal-facts) take the `checkout` they are asked about, one read for each.
- A [Workspace's Git status](#workspace-git-status-reads) names the `repositories` its folder holds;
  the counts beside them are their sums.
- `branch-checked-out` and `folder-taken` name the path that is in the way. A Client without the
  capability reads Git's own refusal in their place.

The [sets corpus](v1/workbench-worktree-sets-conformance-v1.json) covers these shapes in Rust and
TypeScript. What a person can do with the answer is worked out in the Clients, by one rule in each
language that the [choices corpus](v1/worktree-choices-conformance-v1.json) pins: which branches exist
and what opening each does, which worktrees are one Workspace's, when new worktrees share a folder, and
whether the place one stands in is in Git itself, rather than only others of its Project.

## Project organization and Close wire contract

`workspace.set-project` changes one nullable membership; `workspace.create-project` atomically
creates a Project and moves one Workspace. `project.dissolve` removes only the grouping and retains
all Workspaces. Project metadata never establishes terminal, Directory or Git identity.
`workspace.launch` commits placement with the Workspace and its first terminal structure:
`ungrouped`, explicit `project`, `new-project`, or `alongside` a source Workspace whose current
membership is resolved at commit. Workspace-scoped rename, directory and Close commands use the
stable Workspace ID without a mutable Project ID. Retained Worktree Start/Available `projectId`
is required nullable; Workspace and `workspace-directory` sources resolve placement at attachment rather than freezing it.

[`workbench-workspace-group-close.schema.json`](v1/workbench-workspace-group-close.schema.json) owns `workbench.workspace-group-close` and its result, OBWP kinds 23/24. Requests retain the 16 KiB intent cap; results have an independent 1 MiB pre-allocation cap. Start captures a Project ID and its current members; Read uses the operation ID after member removal, and Resume fences attempts 1–64. Available replies carry the Project ID and 0–256 unique members in captured display order; there is no source-last Git grouping. Empty Projects close successfully without members. Start's optional `leaveConfirmed` and the unavailable reason `page-unsaved` follow [Web page commands](#web-page-commands). A nullable child record means unsubmitted; a child record preserves its Close request ID even when its required-nullable observation is unavailable. Existing Close owns status and generation definitions. Bindings enforce a closed predecessor prefix, unique child IDs, complete Closed claims and no recovery from unknown observations. The [shared corpus](v1/workbench-workspace-group-close-conformance-v1.json) covers Rust, TypeScript and structural schema validation. [Runtime ownership](../../apps/orchbee/docs/windows-worktrees.md#project-close-all) supplies authorization, physical cleanup and monotonic retained observations.

## Ephemeral Client view control

`presentation` passively reads one Panel's exact Client-local member. Its `presentation-read`
receipt includes canonical revision, Panel ID and a required nullable selection with Presentation
ID, binding, local attachment generation/incarnation and installed viewport. Payloads are bounded
to 4 KiB. Bindings require the exact requested Panel and a Ready/Busy view at or after the minimum
revision; Applied cannot acknowledge the read. No Client selection fields or canonical data change.

`viewports` reads 1–16 ordered unique Panel IDs; `viewport-read` returns the canonical
revision and nullable primary bindings with unavailable, pending or live/history facts.
Position counters are decimal uint64, and offsets derive from total/start rows and the
actual Client viewport height. Sources preserve Host epoch/attachment/generation/revision
and geometry. The independent bindings enforce metric equations, exact requested membership,
nonzero source identity and Ready/Busy success; pending states cannot fabricate a position.
Payloads are bounded to 12 KiB within the existing frame limits, including owner completion.
The Windows owner reserves memory, permits read-only history observation while Busy and
preserves mutation gates. Queries never acquire viewers or request history/acknowledgement.

`terminal-focus` names one Panel member by exact context, Tab, Panel and nonzero `presentationId`
on ordinary frames 25/26. Applied requires a Ready view of that Panel; whether the Panel holds that
Presentation is the Client's to check, and its absence answers `target-unavailable`. Its cases live in
[a corpus of their own](v1/workbench-client-view-terminal-focus-conformance-v1.json), which the Rust,
TypeScript and JSON Schema witnesses read beside the shared one, so the sealed corpus keeps its
bytes. Only a Client whose `client-server` offer lists `terminal-focus` decodes it; the Server
settles one for any other Client as `rejected: unsupported` at Submit, before delivery.

`content-focus` names one Panel content by exact context, Tab, Panel and `contentId`, which for a
terminal content is its primary Presentation's ID, on ordinary frames 25/26. The Client shows the
Panel, shows that content in it and moves the keyboard to it where it can; Applied requires a Ready
view of that Panel, and a Panel without that content answers `target-unavailable`. Its cases live in
[a corpus of their own](v1/workbench-client-view-content-focus-conformance-v1.json), which the same
witnesses read. Only a Client whose `client-server` offer lists `workbench-areas` decodes it; the
Server settles one for any other Client as `rejected: unsupported` at Submit, before delivery.

`peek` opens `url` in the window's Peek, over what it shows, on `machine` with a `profile` given as
a command gives it and an optional `opener`, on ordinary frames 25/26, whose request bound is the 32
KiB of a page request. The page host registers the page, and only a `peek-opened` receipt
acknowledges it, naming the page's `contentId` with the window's view. A busy phase does not hold
it; a window whose Peek the person is using answers `peek-busy`, and a Peek that comes through the
Session API while the setting that lets Agents use web pages is off is `agent-pages-disabled`. Its
cases live in [a corpus of their own](v1/workbench-client-view-peek-conformance-v1.json), which the
same witnesses read. Only a Client whose `client-server` offer lists `workbench-web-pages` decodes
it; the Server settles one for any other Client as `rejected: unsupported` at Submit, before
delivery, and a peer without that capability finds no Peek operation.

Synchronize and every Client record accept an optional non-null `clientKind`, `desktop` or `tui`,
the kind of Client that publishes the view; an explicit null or another value is invalid. With the
negotiated `client-kind` capability a Client names it and the Server keeps it in that Client's
record; the Server drops it from every record it sends a peer that did not negotiate it. Its cases
live in [a corpus of their own](v1/workbench-client-view-client-kind-conformance-v1.json), which the
same witnesses read, so the sealed corpus keeps its bytes.

Synchronize and every Client record accept an optional `unsavedContents`: 1–256 unique file content
identities, the file contents whose text that Client holds unsaved changes for. Absent means none;
an explicit null or an empty array is invalid. With `workbench-areas` a Client names them and the
Server keeps them in that Client's record until a view of its leaves one out or its view goes;
meanwhile no request removes a listed content, whoever sends it (see `content-unsaved` under
[Area commands](#area-commands)). A Synchronize that repeats a heartbeat repeats its list too, and
another list at that heartbeat is a conflict. The Server ignores the member from any other Client
and drops it from every record it sends a peer that did not negotiate `workbench-areas`. Its cases
live in [a corpus of their own](v1/workbench-client-view-unsaved-contents-conformance-v1.json),
which the same witnesses read.

Every Client view accepts an optional `shownTabIds`: 1–16 unique Tab identities, the Tab each Area
of Tabs of the shown Workspace shows, docked or floating, a picture-in-picture included,
the selection's Tab first and then the other Areas' in layout order. A view without a selection
names none, and a selection naming a Tab heads the list; absent means none was named, and an
explicit null or an empty array is invalid. The bound keeps a listing of the most views within its
64 KiB result, so a Workspace with more Areas leaves the rest out. With `workbench-areas` a Client
names them, and they belong to its view: a change to them is a new view revision. The Server drops
the member from the view of any other Client, and from every view it sends a peer that did not
negotiate `workbench-areas`, in records, control statuses, configured popup answers and Client
events alike. Its cases live in
[a corpus of their own](v1/workbench-client-view-shown-tabs-conformance-v1.json), which the same
witnesses read.

A `workspace-view` intent asks one window how it shows one Workspace, and the window answers
`workspace-view-read` with its view of it: whether it shows the Workspace, its size, where its keys
are, each Area of Tabs it draws in layout order with the Tab it shows, how much of the Area a person
sees (`visible`, `covered` by the large floating window or the Peek, or `hidden`; `folded` is a
File Bar the window has no room for), whether it maximizes the Area, the Area's focused and maximized Panel, the
terminal each terminal Panel of the shown Tab shows with whether the window holds its input, and the
floating window's mode, place and stacking; then the File Bar's visibility, view and the terminal it
follows, and the Peek: `none`, `shown` with the content the page host registered for its page, as
`peek-opened` names it, or `unknown` before that. Whatever the window has not worked out reads
`unknown` or null. A window that does not show the Workspace names no Area and shows no Peek over it; an answer must name the intent's Workspace at or
after the control's minimum revision and agree with the selection of the view it was answered in.
Only a Client that negotiated `workbench-areas` is sent the intent; the Server refuses it as
`unsupported` for any other. It is a passive read, delivered while the Client is busy. Its
completion and status travel on frames 27/28 under the 1 MiB layout ceiling, and its cases live in
[a corpus of their own](v1/workbench-client-view-workspace-view-conformance-v1.json), which the same
witnesses read.

## Client layout observations

The Client view contract additionally owns `layout` intents and `layout-read` completions/status. OBWP kinds 27/28 use a dedicated 1 MiB pre-allocation ceiling; kinds 25/26 keep 32 KiB/64 KiB limits, the first being the page request bound a `peek` needs. Payloads preserve required nullable focus and geometry, canonical Panel/split identities, finite ratios, source availability and four recomputed neighbors. Rust and TypeScript independently enforce bounds, references, actual cell containment and exact request/view correspondence against the extended shared corpus. The [Windows layout owner](../../apps/orchbee/docs/windows-client-layout.md) defines geometry, memory reservations and read-only behavior.

Directional control adds `focus-direction` intent and `direction-focused` / `direction-unchanged` receipts on ordinary frames 25/26. Focus success validates an exact destination distinct from the source and its observed view. No-neighbor validates the source layout revision while allowing an unrelated current context. The shared corpus covers closed shapes, revisions, target/intent mismatches and invalid directions.

Under `workbench-areas` a layout may carry `areasBeyond`: for each side, null or the Area of Tabs the
observing Client's keys move the focus into past the source's Area's edge, the nearest beyond it and
then the one sharing the most of it, with the Tab that Client shows there and that Tab's focused
Panel. A side names an Area only where the source stands at its Area's edge, and never the source's
own Area; absent means the Client did not work them out, and an explicit null is invalid. A
`focus-direction` intent may carry `acrossAreas: true`, sent only to a Server that lists
`workbench-areas`: at the edge the Client then moves into the Area beyond as its keys do, and its
`direction-focused` receipt may name a Panel in that Area, which the view's selection names in
another Terminal Context. Without it the focus stays in its Tab and an edge answers
`direction-unchanged`, as before. The Server leaves `acrossAreas` out of every control it delivers
to a Client, and `areasBeyond` out of every layout and `acrossAreas` out of every command it sends a
peer, that does not list `workbench-areas`. Their cases live in
[a corpus of their own](v1/workbench-client-view-area-crossing-conformance-v1.json), which the same
witnesses read.

Split adjustment adds strict `resize` and `set-split-ratio` intents and `layout-adjusted` receipts on frames 25/26. Amounts are finite 0–0.5, ratios finite 0.1–0.9, and binary split paths contain at most 16 indices. The bindings independently validate target/revision/view relationships, distinct ordered slots, the exact setter value or clamped signed resize delta, and the resize-only no-split result. Ordinary Applied cannot acknowledge either intent. The shared corpus contains 64 valid and 115 invalid documents; structural JSON Schema checks supplement independent semantic validators. Runtime lifetime, draw ordering and inactive storage belong to the Windows layout owner.

## Panel custom labels

The [Panel label contract](../../apps/orchbee/docs/native-panel-labels.md) requires nullable canonical `Presentation.customLabel` and `panel.rename` with exact context/Tab/Panel IDs. A non-null override is nonempty, trimmed and at most 512 Unicode code points; no override is explicit null. Omitted fields and whitespace-only fallback labels reject. Update `label` is optional/nullable, bounded before Unicode White_Space trimming, and normalizes blank input to null. Rust and TypeScript independently implement that normalization (NEL is whitespace; BOM is not). The creation `label` and all identities/bindings stay unchanged. `panel.split` may carry an optional nullable `customLabel` with the same override grammar, stored on the new primary Presentation in the creation commit; omission or null leaves no override. This is one coordinated experimental OBWP v1 cohort; strict older readers may reject the new field/action. Shared command conformance includes canonical set/clear and normalized forms.

Panel swap uses the shared structural placement authority for one atomic same-Tab whole-leaf exchange, preserving Split/slot and terminal identities. The Windows CLI separately acknowledges source focus through the original Client; known canonical commits survive later failure or unknown focus. [Native Panel swap](../../apps/orchbee/docs/native-panel-swap.md) owns the workflow, receipt and evidence.

`set-split-ratio` accepts optional `expectedSplit:{splitId,firstSlotId,secondSlotId}`. When present all three are required, ordered slots must differ, and explicit null is invalid. The Client compares exact identity before writing; `layout-adjusted` receipts must match all three. Omission retains ordinary path-setter behavior. Shared corpus cases cover replaced identities, missing fields and duplicate slots. This additive field requires a matched cohort and adds no Desktop CLI command.

## Tab insertion boundary contract

`tab.move-index { terminalContextId, tabId, insertIndex }` extends shared canonical Tab ordering;
the original direction `tab.move` contract is unchanged. `insertIndex` is an integer in 0..256 and
denotes a zero-based boundary in the original order. After exact context/target and tree membership
composition, the Server rejects a value above its current Tab count as
`tab-move-index-out-of-bounds`. Source/source+1 boundaries are unchanged; the count boundary appends.
Both direction and indexed movement preserve pin/group metadata. Exact placement that would break
the pinned prefix or split a contiguous group returns retained `tab-move-order-conflict` without
mutation, retirement or implicit regrouping; valid placements retain complete Tab records.
It reuses `tab-moved` and `unchanged`, the shared revision, retained results and atomic commit owner,
without terminal or focus effects. The request fingerprint includes the action kind and boundary.
The corpus covers bounds, decimal integer normalization, missing/extra/conflicting fields and
negative/fraction/string/boolean/null refusal. Matching experimental cohorts activate and roll back
together; old strict decoders cannot mix, and no durable migration is added. Executable evidence
belongs to the Server/native CLI tests; the TLA asset is not executed in this parity work.

## Automatic Tab naming

The [Tab label contract](../../apps/orchbee/docs/native-tab-labels.md) owns optional `automaticLabel` metadata. New Tabs without a supplied label use their current context position; explicit numeric names and legacy Tabs remain fixed. CLI queries, label selectors and TUI display agree after move or close, and rename chooses a fixed name. The current version-1 `api snapshot` exposes canonical metadata; the offline API catalog lists its schema. Shared protocol consumers require a matching cohort.

## Automatic Workspace naming

`Workspace` and `workspace.launch` carry the same optional boolean `automaticLabel`; omission is
fixed and serialization omits `false`. The [location label contract](../../apps/orchbee/docs/native-location-labels.md#automatic-workspace-names)
owns when Server advances an automatic label from the first terminal's directory and how
`workspace.rename` fixes it. `Workspace` also carries optional `terminalDirectory`, the first
terminal's observed directory, which the same contract owns. The shared corpus covers an automatic
launch request and an automatic Workspace with a terminal directory in a snapshot; `api snapshot`
and event Workspace data expose the same fields.

Client-owned Agent attention reads name 1–100 unique canonical Agent session IDs. `agent-attention` submissions and `attention-read` completions use kind 29 with a 64 KiB pre-allocation limit; responses remain kind 26. Entries preserve request order, nullable missing-session state, observation generation/sequence, semantic-change revision and seen, together with a boot-authenticatable changes cursor and nullable host focus. Workbench binds the lightweight Agent protocol DTOs without owning Agent state. The [Client attention owner](../../apps/orchbee/docs/native-client-attention.md) defines read availability, unchanged acknowledgement, bounded receipt storage and CLI cursor authentication.

Physical `terminal-agent-attention` reads instead name 1–100 unique full presentation/creation/Host
bindings; `terminal-attention-read` preserves ordered nullable sequence/seen entries, report revision
and nullable outer focus. They use the same kind-29/64-KiB submission/completion envelope and read
lifecycle. Exact binding/order checks apply to intent/result correlation; no canonical Session is
synthesized. [Physical acknowledgement ownership](../../apps/orchbee/docs/native-client-attention.md#physical-terminal-observation-and-paint)
defines the Server/Client join and paint gates.

## Retained Panel relocation

`panel.relocate` retains the exact source context/Tab/Panel tuple. Its `tab` destination accepts
optional `terminalContextId` and `targetPanelId`; absent context means the source context, and
absent Panel retains root grafting. `new-tab` accepts optional `terminalContextId` and `label`;
absent label creates an automatically numbered Tab. `float`, one of the [Area commands](#area-commands),
adds a new Tab to the Workspace's floating window. `new-workspace` requires nullable `projectId` and
`label`, with optional `primaryDirectoryId`, `primaryDirectoryPath` and `tabLabel`. The directory ID and path are mutually exclusive; a path requires Worker validation and creates the Directory atomically with relocation, returned as optional `transfer.createdDirectoryId`. Optional fields are omitted; explicit
null is invalid for these optional fields. Directory IDs resolve in the global Directory pool,
independently of Project membership. The nullable Project ID selects optional organization.

`panel-relocated` and `panel-relocated-to-new-tab` retain their existing identity fields and
optionally carry `transfer`: required `targetTerminalContextId` and `closedSourceTab`, optional
`closedSourceWorkspaceId` and `createdWorkspaceId`. It is present for a cross-context move or
source-Tab removal. New Workspace relocation uses the new-Tab result and includes its created
Workspace identity. Legacy same-context nonclosing results omit transfer. All terminal bindings
survive. The [Server relocation model](../../apps/orchbee-server/docs/workbench-authority.md#accepted-panel-relocation-model)
owns source removal, candidate bounds, publication and Workspace binding conservation; Client ratios and
focus remain outside this atomic structural result. Shared command fixtures cover the new forms,
legacy forms, omitted labels and invalid/null optional values.

## Area commands

A Client sends these commands and forms only to a Server whose `client-server` handshake answer
lists `workbench-areas`. A command names a Panel content by `contentId`: a file content's own
identity, or a terminal content's primary Presentation identity. Optional fields are omitted, and
explicit null is invalid.

- `content.move` moves a Panel's content. Its `destination` is `split`, a new Panel beside the
  optional `targetPanelId`, else beside the whole Tab; `new-tab`, with an optional `label` and
  `index`; or `float`, a new Tab of one Panel at the end of the source Workspace's floating window,
  which an optional `raised` marks so as the window opens. An omitted `terminalContextId` is the
  source's. No destination puts a content into an existing Panel. `content-moved` names the Panel
  the content now sits in. A `split` beside the content's own Panel, or beside the whole Tab that
  Panel alone fills, leaves the content where it stands and answers `unchanged`.
- `content.close` closes a Panel's content, and so the Panel. A file content closes at once,
  answered `content-closed`; a terminal content closes with its child terminals as a closed Panel's
  terminals do, answered `content-close-accepted` under its `closeRequestId`.
  `content.close-if-idle` closes only when the authority's own evidence shows idle shells, else it
  is rejected `confirmation-required`.
- After a move or a close, the emptied Panel closes, then its emptied Tab, then the emptied floating
  window.
- What a command floats joins the floating window the Workspace has, as Tabs at its end, and opens
  one only where it has none. The File Bar never floats.
- `area.merge` joins the Tabs of the Area of Tabs `terminalContextId`, docked or floating, in their
  order and with their groups, to the end of another Area of Tabs of its Workspace,
  `targetTerminalContextId`, pinned Tabs joining the end of its pinned ones; the source Area goes.
  `area-merged` names the target.
- An Area of a Workspace is named as `{"kind":"tabs","terminalContextId":…}`, an Area of Tabs, or
  as `{"kind":"file-bar"}`, the Workspace's one File Bar, which a Workspace without a layout also
  has.
- `tab.relocate` moves one Tab of the Area of Tabs `terminalContextId`, named by `tabId`, or one of
  its Tab Groups whole, named by `groupId`; exactly one of the two is present. Its `destination` is
  `area`, another Area of Tabs `terminalContextId` of any Workspace, at the optional `index`, a
  boundary among that Area's Tabs, else at its end; `new-area`, a new Area of Tabs of the source's
  Workspace on the `direction` side of the docked Area `target`, taking half its space, or along
  the layout's edge without one; or `float`, the floating window of the source's Workspace. A single
  Tab leaves its group, and a group keeps its name and color; a group the Area lacks, or one
  without a Tab, is `tab-group-unavailable`. Pinned Tabs join the target's pinned ones; an `index`
  that would break the pinned prefix or a group is `tab-move-order-conflict`, and one past the
  target's Tabs is `tab-unavailable`. A move that would leave everything where it is, such as an
  Area's every Tab onto that Area's own edge, is `area-unavailable`. `tab-relocated` names the Area
  and the Tab, for a group its first Tab, where it now is.
- `area.relocate` moves the Area `area` of `workspaceId`. Its `destination` is `edge`, docked on the
  `direction` side of the docked Area `target`, taking half its space, or along the layout's edge
  without one, a docked Area leaving its place first; `split-edge`, docked in the same way beside
  all that the layout's split `splitId` holds; `float`, for an Area of Tabs alone; or `layout`,
  which docks the floating window as the rightmost Area of Tabs, at about a third of the layout's
  width and left of a File Bar at the right edge. The File Bar moves to the other side as
  `edge` along the layout's edge on that side. An Area onto its own edge, a move that leaves the
  split tree arranged as it was, `float` of the floating window or the File Bar and `layout` of a
  docked Area are `area-unavailable`; a split the layout does not hold, or no longer once the Area
  has left it, is `split-unavailable`. `area-relocated` carries the new revision; an Area of Tabs
  keeps its Terminal Context.
- `area.set-split-ratio` sets the `ratio` of the split `splitId` of the layout of `workspaceId`,
  the first of its two Areas' share, when it still is `previousRatio`, else it is rejected
  `revision-mismatch`; a split the layout does not hold is `split-unavailable`. It answers
  `split-ratio-configured`, or `unchanged` when the ratio already is `ratio`.
- After any command, an emptied Area of Tabs leaves the layout, docked or floating, and in the split
  tree the other side of its split takes the split's place; a Workspace's last docked Area of Tabs
  stays, empty. `last-docked-area` rejects a command that would float that Area or join it to the
  floating window.
- `content.file.open` opens a file content of `workspaceId` on `machine`, with its `label`, `editor`
  text and optional `path`: `new-tab`, a new Tab of that Workspace's Area of Tabs
  `terminalContextId`; `split`, a new Panel on the `direction` side of the Panel `panelId` of the
  Tab `tabId` there, which a split past a bound refuses as `resource-limit`; or `float`. A Client
  sends `split` only to a Server whose handshake answer also lists `file-content-split`. A file
  content of that Workspace on the same machine with equal `editor` text is the same view: the
  Server opens nothing and names it in `file-content-opened` with `existing: true`.
- `content.file.update` changes at least one of a file content's `label`, `path` and `editor`.
- `panel.relocate` also takes a `float` destination. Its `panel-relocated-to-new-tab` result
  carries a `transfer` naming the floating window's Terminal Context.
- The `new-tab` destination of `content.move`, `panel.relocate` and `content.file.open` takes an
  optional `index` in 0..256: the new Tab's place, a boundary among the Area's Tabs before the move
  that counts a source Tab the move closes, as `tab.move-index` counts its own Tab; without one the
  new Tab goes at the end. Placed at an index, the unpinned new Tab joins the group of the Tab it follows, as
  `tab.create`'s `after-tab` placement does. An index past the Area's Tabs is `tab-unavailable`, and
  one before a pinned Tab the move leaves is `tab-move-order-conflict`.
- `content-unavailable` rejects a content the Panel does not hold, and `area-unavailable` an Area
  the command cannot use there.
- `content-unsaved` rejects a command that would remove a file content some Client lists in its
  view's `unsavedContents`: `content.close` of it, `panel.close`, `tab.close` or `workspace.close`
  over it, or their `if-idle` forms, or `workspace.replace-layout` over it. A Tab set close, a Workspace group close and a Worktree removal
  answer their own `busy` instead, and a Client without `workbench-areas` reads such a command's
  refusal as `terminal-busy`. Moves and `content.file.update` go ahead.

The [Area command corpus](v1/workbench-command-areas-conformance-v1.json) holds their cases for
every binding, and the [file split corpus](v1/workbench-command-file-split-conformance-v1.json)
those of `split` in `content.file.open`.

## Web page commands

A Client sends these commands, and `leaveConfirmed`, only to a Server whose `client-server`
handshake answer lists `workbench-web-pages`, and `fileUrl` only to one that lists
`workbench-local-pages`. Optional fields are omitted, and explicit null is invalid. A command gives a page a profile as `{"kind":"default"}`, `{"kind":"named","profileId":…}`,
`{"kind":"temporary"}`, a new Temporary instance, or `{"kind":"temporary","temporaryId":…}`, the
live instance whose logins the page shares.

- `content.web.open` opens a page of `workspaceId` on `machine` with `profile`: at `url`, or at the
  file of `machine` that `fileUrl` names, else blank, with an optional `opener`. With `adopt`, the `contentId` of the page a Desktop window shows
  as its Peek, that page enters the layout under its identity, on the machine it runs on and with
  the profile it uses, its Temporary instance included, whatever `machine` and `profile` name. Its
  `destination` is `beside`, the caller's `terminalContextId`, `tabId` and `panelId`; `new-tab`, a
  new Tab of the Area of Tabs `terminalContextId`, docked or floating, at the optional `index` as
  `content.file.open` places one; `split`, a new Panel on the `direction` side of the Panel
  `panelId` of the Tab `tabId`, which a split past a bound refuses as `resource-limit`; or `float`,
  with the optional `raised`. The Server resolves `beside` by the layout's split structure alone.
  For a docked caller it walks up to the nearest left-right split with the caller's Area on its
  left, past the splits that hold it on their right, above or below, and opens a new Tab in the
  first Area of Tabs of that split's right side in reading order, never the File Bar; in
  `[[A | B] | C]` a page beside B opens in C. When that side holds only the File Bar, or no split
  holds the caller's Area on its left, it opens a new Area right of the caller's. For a floating
  caller it splits the caller's Panel to the right while nothing is there, else opens a new Tab
  after the caller's Tab in that float.
- `web-content-opened` names the page's Panel and how it was shown: `placed` is `new-tab`,
  `new-area`, `split` or `float`. When the Server refuses the new Area or split, the page opens in
  a new Tab after the caller's, and `fallback`, `area-limit` or `split-limit`, says why; only
  `new-tab` carries one. A page of the Workspace that already shows that address on the same machine
  and profile in the Area the new one would join is shown again without loading: the answer names it
  with `existing: true` and without `placed`.
- `content.web.update` records the address, `url` or `fileUrl`, or the `title` a page of the layout
  shows now, at least one of them, at most once a second for each page: one within that second
  answers `unchanged`, and the latest values commit when it is over. Only the Session's page host
  sends it; from any other connection it is `denied`.
- `content.web.set-machine` and `content.web.set-profile` move a page to another `machine` or give
  it another `profile`, with which it loads its address again as a new instance, answered
  `web-content-updated`, or `unchanged` when the page already runs there or uses that profile.
- A command that moves a page or closes pages first runs the leave check of each loaded page it
  would unload, those known to ask before they are left (`confirmsLeaving`) first, and stops at the
  first page that asks, or whose check the page host leaves unanswered for 10 seconds: the command
  is refused `page-unsaved`, and the pages it has not reached stay untouched. When it does not
  commit after all, the pages it unloaded load again. A page that is not loaded closes without a
  check. These commands are `content.web.set-machine`, `content.web.set-profile`, `content.close`
  and `content.close-if-idle` of a page; `panel.close`, `tab.close` and `workspace.close` with
  their `-if-idle` forms, which check no page while their terminals are busy;
  `workspace.replace-layout`; the Start of a
  [Tab set Close](#tab-set-close-wire-contract) or a
  [Workspace group Close](#project-organization-and-close-wire-contract); and a Worktree `remove`.
  Once its checks passed, the command runs, and answers, at the revision current then, which may be
  later than the one it expected.
  Each but `content.close-if-idle` carries `leaveConfirmed`. `leaveConfirmed: true` from a
  connection on which a window publishes its view says that a person in that window confirmed
  leaving the pages known to ask before they are left: they unload without asking, and each other
  page still runs its check. From any other connection it changes nothing, so an Agent's command is
  refused `page-unsaved` with no one asked. A Client without `workbench-web-pages` reads
  `page-unsaved` as busy: `terminal-busy` for a command and `busy` for the others.
- `browser-profile.create` adds a profile of `name` to the catalog, answered
  `browser-profile-created` with its `profileId`; a name the catalog holds in any case is
  `profile-name-taken`. `browser-profile.delete` starts deleting a profile no page uses, in a
  Workspace or a Peek, else it is `profile-in-use`: answered `browser-profile-deleting`, the
  profile stays in the catalog as `deleting`, and in the page host's `profileClears`, until the
  page host has cleared its logins on every machine and sends `browser-profile.delete-complete`,
  answered `browser-profile-deleted`; from any other connection that is `denied`. Asking again
  while it is deleting changes nothing and is answered `browser-profile-deleting` at the current
  revision.
- `profile-unavailable` rejects a profile a page cannot take: no named profile of the catalog, one
  being deleted, or no live Temporary instance. `url-invalid` rejects an address whose host a page cannot
  load: an empty host, one holding anything but letters, digits, hyphens, dots and underscores
  outside an IPv6 address's brackets, or a port past 65535; a `url` of any other scheme than `http`
  or `https`, and a `fileUrl` of any other form, is no address at all. `agent-pages-disabled` rejects `content.web.open`, `content.web.set-machine` and
  `content.web.set-profile` that come through the Session API, from a connection on which no
  window publishes its view, while the Session setting `agents.web_pages` is off; a person's own
  commands from the Desktop or the TUI, closing and moving pages and the profile catalog are never
  refused for it. A Client without `workbench-web-pages` reads none of these reasons.

`content.web.open` and `content.web.update` take the 32 KiB bound of a page request, so the
longest address fits. The [web page command corpus](v1/workbench-command-web-pages-conformance-v1.json)
holds their cases for every binding, the
[local page command corpus](v1/workbench-command-local-pages-conformance-v1.json) those of `fileUrl`,
and the
[page leave corpus](v1/workbench-page-leave-conformance-v1.json) those of `leaveConfirmed` and
`page-unsaved` in the Tab set Close, Workspace group Close and Worktree contracts, whose own
corpora are sealed. So are the Areas corpora, so the web page ones hold the cases of `raised` too.

## Commands of the page of ports and processes

A Client sends these commands only to a Server whose `client-server` handshake answer lists
`workbench-processes`.

- `content.processes.open` shows the page of `workspaceId` on `view`. Without one, it opens as a Tab
  of its own at the end of the Workspace's floating window, which `raised: true` marks so as the
  window opens, as `content.move` does. A Workspace that has one keeps it where it is, turned to
  `view`. `processes-content-opened` names the page's Panel, with `existing: true` for the page that
  was there: bringing it to the front is the window's.
- `content.processes.update` turns the page `contentId` to `view`, answered
  `processes-content-updated`, or `unchanged` when it shows that already.

The [command corpus](v1/workbench-command-processes-conformance-v1.json) holds their cases for every
binding.

## Command of the usage page

`content.usage.open` shows the usage page of `workspaceId`, where and as `content.processes.open`
shows its page, `raised` included. `usage-content-opened` names the page's Panel, with
`existing: true` for the page that was there. A Client sends it only to a Server whose
`client-server` handshake answer lists `workbench-usage`. The
[command corpus](v1/workbench-command-usage-conformance-v1.json) holds its cases for every binding.

## Workspace metadata

[`workbench-workspace-metadata.schema.json`](v1/workbench-workspace-metadata.schema.json) defines `workbench.workspace-metadata` and its result, OBWP kinds 31/32. Read accepts 0–8 ordered unique Workspace IDs; Report accepts 1–16 unique token patches with optional uint64 sequence and bounded TTL. Results have a separate 128 KiB pre-allocation cap; requests retain the 16 KiB intent cap. The [shared corpus](v1/workbench-workspace-metadata-conformance-v1.json) checks both language bindings. Bindings additionally enforce uint64 range, unique result identities and encoded byte limits; raw Rust decoding rejects duplicate token keys. The [owning model](../../apps/orchbee/docs/windows-workspace-metadata.md) defines permission, expiry, capacity and query consistency.

[Panel metadata schema](v1/workbench-panel-metadata.schema.json) and [conformance corpus](v1/workbench-panel-metadata-conformance-v1.json) define OBWP 33/34 reports and reads. Rust and TypeScript validate semantic row/source/order invariants beyond JSON Schema; raw Rust decoding also rejects duplicate keys.

The [Panel Agent schema](v1/workbench-panel-agent.schema.json) also covers generation-pinned
physical `observe` / `observed` reads. The shared corpus checks required nullable cursors, nonzero
Host identities and semantic change shapes; language bindings additionally enforce contiguous
sequence/head/current-state consistency. Exact cursor coverage belongs to request/result correlation.

Panel reports admit idle, working, blocked, done, error and unknown. Published Panel state adds opening, which only the Server publishes while an Agent process is seen and its screen is not yet recognised; reports cannot assert it. Done and error require explicit state reports; screen rules cannot assert outcomes. Client read acknowledgement is independent and never converts idle into completion. The shared corpus carries explicit done/error requests and unknown fallback explanations.

Report views and physical state snapshots additionally publish `completion`: `none`,
`awaiting-input` or `acknowledged` (omission decodes as `none`). The Server retains this fact for
the exact physical binding and Agent incarnation, including working through temporary unknown
observations to idle. An accepted edit or paste consumes it for every Client without changing
the raw state or provider semantic sequence. A completion change advances the report revision.
Clients use the shared presentation projection for this fact; per-Client unread acknowledgement
remains separate. [Native attention](../../apps/orchbee/docs/native-client-attention.md) records
the staged GUI consumer and acceptance boundary.

Physical `explain` uses the same exact binding and read permission. Its `explained` result keeps
current report view separate from raw screen-rule prediction, with a required physical sample and
required nullable manifest, winner and publication skip/fallback fields. Rust/TypeScript enforce
first-highest-priority selection, state/flag coherence and evidence bounds. Unknown providers
refuse; known providers without matching state evidence use explicit unknown fallback. The existing 512 KiB result
limit applies. This unpublished cohort changes together; canonical OBAP explanations remain separate.

Active rule provenance extends physical Explain with an optional `manifest` object: source
(`bundled`, `local-override`, `remote-cache`), required nullable actual path/cached version,
shadowing and bounded typed warnings. Missing metadata preserves the earlier shape; explicit null
is rejected. Remote source/version and warning source uniqueness are checked by both bindings.
The CLI carries this metadata in its sole version-1 envelope.

A physical `explain` request may set `inputArea: true`. The Server then adds `inputRow` to its
`explained` result when the provider's [screen rules](../../apps/orchbee-server/docs/agent-screen-model.md#input-area)
place an input area on the sampled screen: that area's first row, counted from the top of the live
screen of the sample's frame generation and revision. Without the flag the Server never adds it, so
earlier Clients and the CLI `agent get` `detection` member keep their shape. Omission means unknown and
explicit null is rejected. A Server that serves the flag lists the `agent-input-area` capability in
its `client-server` handshake answer, and a Client sets the flag only when the answer lists it.
[Native terminal output](../../apps/orchbee/docs/native-terminal-output.md#agent-input-area) owns
the consumer.

Physical Explain also carries a required `identity`: the Server's current Agent identity result for
that Terminal generation, in the `AgentProcessIdentity` wire form owned by the Agent observation
protocol crate. `identify` names one presentation ID and returns `identified` with the Workbench
revision, the full binding of the presentation's current Terminal generation, its `identity`, and a
required nullable `anchor` (`{pid, providerId}`, the `AgentProcessAnchor` of the run Panel reports
attribute to it). An `agent` identity requires an anchor with the same provider; Rust and
TypeScript check that pairing beyond the JSON shape. Missing membership refuses and an unbound
presentation is `unbound`. A Client whose `client-server` answer lacks `agent-provider-doubao` reads
Doubao CLI as its own release did: an `agent` identity of it as `none`, an anchor naming it as
`null`, and an `explain` under its screen rules as `failed` with `unavailable`. The Server answers
both from its process identity state under one coordinator lock. This unpublished cohort changes
together.

Compact physical `states` reads accept 0–64 unique presentation IDs and return rows in request order,
with Workbench/report revisions and a required nullable full binding/sequence/Agent/state snapshot.
Missing membership refuses the batch; no current physical observation yields null. Empty reads fence
the report revision. Rust/TypeScript share strict shapes, unique/order checks and the conformance
corpus; Server retains current Worker and physical identity admission.

A snapshot may carry `displayStateSince`: when the Agent began to show its display state, which is
its state with the completion, in Unix milliseconds by the Server's clock, from 1
to 9007199254740991. The Server gives it only for a state it saw begin: one that followed another in
its sight, or the first state of an Agent it has watched since the Agent's process started.
`unknown` begins nothing, so an Agent that shows the same state after it keeps the earlier time, and
`opening` begins another run. An Agent the Server finds already running, as after the Server's own
restart, has no time until its state changes. The Server sends the member only to a Client whose
handshake answer lists the `client-server` capability `agent-state-since`; any other Client reads
each snapshot without it. Shared conformance cases in
`workbench-panel-agent-state-since-conformance-v1.json` cover a time, its upper bound, its absence
and the rejected values.

The `agent-focus` ClientView intent retains an exact context/Tab/Panel/Presentation and a canonical
Session or full physical Agent target. Bindings validate nonzero physical identity and presentation
correspondence; applied receipts require the exact Ready Client selection. It uses the existing
navigation frames and retained operation lifecycle. [Agent navigation](../../apps/orchbee/docs/native-agent-navigation.md)
owns explicit acknowledgement and rejection after identity loss.

## Installed Agent manifest operations

`workbench.agent-manifests` / `.result` use OBWP 37/38 and a 512 KiB result bound. Strict Rust,
TypeScript and JSON contracts cover installed snapshots and pending/applied/failed reload receipts.
Current and operation queries are read-only; reload uses an explicit Session-lifetime operation ID.
The shared `workbench-agent-manifests-conformance-v1.json` corpus covers accepted and refused
shapes, nullable fields, numeric versions, sources, revisions and duplicates. Semantic byte/version
and cross-field checks supplement JSON Schema. These DTOs describe actual installed state and do
not claim remote fetch/update support. The Server screen model owns installation and receipt limits.

Both Panel carriers also admit `read-presentations` and `presentations-read` for exact primary or child report/metadata observations: four unique ordered Presentation IDs, empty revision fences, required owning `panel` rows, and shared Panel IDs across different members. Rust/TypeScript enforce payload invariants and metadata field-order ownership identically to primary reads. Existing primary read/write shapes remain unchanged. The shared corpora cover exact-member bounds, strict wrappers, same-Panel members and unbound payloads; native callers additionally correlate Presentation, Panel and binding. Ship the protocol with its Server and native TUI consumers as a matched cohort.

## Panel terminal creation extension

`panel.create-terminal` names Context/Tab/Panel plus required geometry and one closed target:
`child { label }`, `unbound { presentationId }` or, as [Area commands](#area-commands) describe,
`content { label }`. Optional `launch { exec, args }` and `profile`
are mutually exclusive when non-null. Optional `options` supplies an absolute `cwd` and literal
`environment` name/value tuples. The shared Rust/TypeScript/JSON corpus covers shape, identity,
program selection, byte bounds, environment restrictions and normalization. Null selectors and
empty options normalize to absent fields. Launch has 128 arguments and 30 KiB combined UTF-8 and
worst-case escaped content; profile is 512 UTF-8 bytes; environment is 32 ASCII-case-unique entries,
1024 combined bytes, and excludes managed names. This request uses the existing 384 KiB native launch
envelope. JSON Schema marks aggregate byte/uniqueness rules that bindings enforce semantically.

`tab.create` and `panel.split` use the same optional launch/profile/options fields, closed
nested shapes, normalization and 384 KiB command envelope as `panel.create-terminal`. All three
preserve literal arguments and environment values; supplying both a non-null launch and profile
is invalid. Default `automaticLabel:false` on Tab creation
normalizes to omission, matching Rust serialization. Null `options` and null environment arrays
are invalid; null cwd and empty environment are omitted. The shared corpus checks these existing
native launch capabilities across Rust, TypeScript and JSON Schema, including extended requests
above the ordinary intent limit. This does not add Desktop commands or change Server launch,
authorization, replay or rollback ownership. Native-only Workspace launch and profile catalog
operations remain outside this binding extension.

`panel-terminal-pending` and `panel-terminal-created` carry revision, Context/Tab/Panel/Presentation;
the final variant includes the existing terminal outcome. They reject split-only fields. The
[Server owner](../../apps/orchbee-server/docs/workbench-authority.md#terminal-creation-inside-an-existing-panel)
requires navigation and terminal creation grants and owns preparation, effects and settlement.
Existing split grammar/result fields are unchanged. Matched private cohorts roll out together;
this extension adds no persistent migration or public CLI command by itself.

## Identity-free layout materialization

The command binding also admits `tab.create-layout` and its final `tab-layout-created` receipt.
A validated recursive template carries labels, manual overrides, files, pages and binary
Split orientation, with no caller-provided identities or bindings. A `file` leaf names its `path`,
`machine` and `label`, and optionally its `editor` text; a Client sends one only to a Server whose
`client-server` handshake answer lists `workbench-areas`. A `web` leaf names its `machine` and
optionally its `url` or `fileUrl`, and opens in the Default profile; a Client sends one only to a
Server that lists `workbench-web-pages`, and `workbench-local-pages` for a `fileUrl`, which refuses a template holding a page as `content.web.open` refuses
a page: `url-invalid`, `resource-limit` and `agent-pages-disabled`. A `processes` leaf names its
`view`; a Client sends one only to a Server that lists `workbench-processes`. A `usage` leaf names
nothing more; a Client sends one only to a Server that lists `workbench-usage`. The
[Area command corpus](v1/workbench-command-areas-conformance-v1.json), the
[web page command corpus](v1/workbench-command-web-pages-conformance-v1.json), the
[local page command corpus](v1/workbench-command-local-pages-conformance-v1.json), the
[processes command corpus](v1/workbench-command-processes-conformance-v1.json) and the
[usage command corpus](v1/workbench-command-usage-conformance-v1.json) hold their cases. Rust
and TypeScript enforce 24 leaves of any content, 16 levels and 16 children per terminal leaf in
addition to the closed JSON structure. The whole
command is bounded to 1 MiB; other commands retain their individual limits even though the shared
command frame can carry the larger template. The Server owns atomic allocation and publication;
physical member creation remains a separate retained command. This private contract alone does
not establish the public CLI export/apply roundtrip.

`workspace.replace-layout {workspaceId, layout, leaveConfirmed?}` replaces a Workspace's Areas with
a template's: `root`, a tree of `tabs` Areas, the one `file-bar` and binary `split` nodes, each with
its `orientation` and an optional `ratio` for its first child, absent for half; and the optional
`floating` Areas, oldest first, where a floating `file-bar` takes an optional `side`, absent for the
right; what several hold joins one floating window, and that File Bar docks, as the Server installs
the template. Each Tab of a `tabs` Area carries a `label`, `automaticLabel` and a `layout` that
`tab.create-layout` admits, and the template carries no identity. Rust and TypeScript enforce what a
Workspace's layout holds beyond the closed JSON structure: exactly one File Bar, a `tabs` Area in
the tree, a Tab in each floating `tabs` Area and in each `tabs` Area of a tree holding more than
one, and at most 256 Areas, 256 Tabs per Area and 16 levels. A Client sends it only to a Server that
lists `workbench-areas`, one holding a page only to a Server that also lists `workbench-web-pages`,
within the same 1 MiB. It is answered `workspace-close-accepted` and read as a Workspace Close until
it commits; `leaveConfirmed` is as for `workspace.close`. The
[Server Close owner](../../apps/orchbee-server/docs/terminal-tab-close.md#workspace-layout-replacement)
owns its admission, refusals and the one commit that installs the template.

## Session configuration publication

`workbench.configuration` (OBWP kind 39) carries `current` or `reload`; `workbench.configuration.result` (kind 40) carries a closed current/reloaded/failed outcome. Each frame is capped at 256 KiB. The [configuration schema](v1/workbench-configuration.schema.json) owns the closed structural shape and code-point ceilings; the shared corpus checks structural and UTF-8 semantic boundaries, while the independent Rust/TypeScript bindings additionally enforce the stated UTF-8 byte limits. Snapshot revision 0 denotes the startup baseline; positive revisions denote explicit publications. Every successful snapshot includes a required, closed `diagnostics` record with at most 128 entries in strict ascending `(field, reason)` order by Unicode scalar value and no duplicate pair; `omittedCount` is 0–65536. Each nonempty field is control-free and at most 256 UTF-8 bytes, each reason is a lowercase ASCII kebab token of at most 64 bytes, and disposition is one of `defaulted`, `disabled` or `ignored`. The canonical keys-only profile is capped at 64 KiB, and optional failure diagnostics are required nullable paired values (128 UTF-8 bytes, no controls, only for load failure). Request and Session identities must match; a successful result must match the requested action.

The [Windows configuration owner](../../apps/orchbee/docs/windows-cli-configuration.md#live-configuration-reload) owns authorization, frozen path, candidate validation, publication, Client installation and shutdown. A publication is not an acknowledgement from every Client. Lost submitted reload replies remain unknown and are not retried automatically. No Desktop command is added; matched private cohorts roll out together without a persisted migration.

Snapshots also carry the creation defaults the native Client consumes: exactly one of the Worktree location members, and required string `newCwd` (`terminal.new_cwd`: `follow`, `home`, `current`, `workspace`, or a nonempty control-free absolute path of at most 4096 UTF-8 bytes). Native CLI creation reads `newCwd` from the current snapshot instead of `config.toml`. A Server sends string `worktreesPath` only to a Client whose handshake answer lists the [`worktrees-path` capability](../connection/README.md#generation-registry): the Worktree location rule in force as written (`worktrees.path`, else the rule the earlier `worktrees.directory` stands for, else `../{repo}-worktrees/{branch}`; a nonempty control-free rule of at most 4096 UTF-8 bytes that holds `{branch}` and no brace outside `{repo}` and `{branch}`). That Server resolves the rule for each creation, and such a Client uses it only to preview the destination and edits it only through `worktrees.path`. Any other Client, such as 0.1.0-beta.31, reads the sealed nullable `worktreesDirectory` its [corpus](v1/workbench-configuration-conformance-v1.json) pins: the absolute folder when the rule is that folder followed by `{repo}` and `{branch}`, else null. Under a folder that Client places a create itself, and under null it sends no path and the Server places the checkout by the rule. A Client reads either member, so from a Server without the capability it places a create under the folder as that release's Clients did and shows no location. The [`worktreesPath` corpus](v1/workbench-configuration-worktrees-path-conformance-v1.json) pins the newer member and that a snapshot carries exactly one of the two. The [Worktree location corpus](v1/worktree-path-conformance-v1.json) pins the rule's admission, folder names, resolution, the folder of several repositories, where `{repo}` stands for the name of their group, and settings-page display for the Rust and TypeScript bindings, so a preview names the folder the Server creates. Snapshots carry no launch program or theme: the settings snapshot carries the default launch profile and application appearance. Matched private cohorts change together, and the sole version-1 public CLI configuration document projects the same fields.

## Transient Client notifications

`workbench.notification` (OBWP kind 41) carries show/listen; `workbench.notification.result` (kind 42) carries show/listening/failed. Frames retain the 16 KiB intent bound. The [notification schema](v1/workbench-notification.schema.json) and shared corpus bind Rust and TypeScript to closed shapes, required nullable body/pending values, four corner positions and none/done/request sound. Normalized title/body contain at most 80/240 Unicode scalar values, collapsed ASCII spaces and no controls. Correlation matches both identities and the requested action; shown is true exactly for the shown reason.

The [Windows notification owner](../../apps/orchbee/docs/windows-notifications.md) defines authorization, connection-owned bounded inboxes, expiry, replay and UI handoff. This is ephemeral, matched-cohort transport, with no persistence migration or Desktop command. The sole version-1 public `orchbee.notification.show` document exposes submission facts, including null replies after uncertain submission; it does not promise display acknowledgement.

## Outer Client title publications

`workbench.window-title` (OBWP 43) carries set/clear/listen; `workbench.window-title.result` (44) carries published/listening/failed under the 16 KiB intent bound. The [closed schema](v1/workbench-window-title.schema.json) and shared corpus bind Rust and TypeScript: a required nullable title, positive decimal u64 revision, control-free 200-scalar trimmed title, and reason/changed/title consistency. Request/reply identity, Session and action must match.

[Windows title ownership](../../apps/orchbee/docs/windows-terminal-title.md) defines bounded replay, connection focus routing and restoration. The public `orchbee.terminal.title` v1 receipt distinguishes publication from physical display. This private cohort addition does not change persisted documents.

## Window title template inputs

The matched-cohort `workbench.window-title` listen action requires `context` with workspace/tab/panel/terminalTitle, each a control-free string of at most 200 Unicode scalars (empty allowed); `tab` is the Tab's name as its strip shows it, not its stored label. Only foreground rendering consumes these display values; they never confer selection authority. `ConfigurationSnapshot.windowTitle` is a required raw string bounded to 4096 UTF-8 bytes, allowing empty and malformed templates for the documented advisory policy. Rust/TypeScript bindings enforce byte/scalar bounds; schema and corpus keep field presence and closed shapes. Public configuration, check, failure and API catalog documents use their sole version-1 contracts.

## Custom-notification policy projection

The matched private notification message requires nullable `position`: null delegates to the receiving Client policy. Show outcomes add `disabled` for the Server-off/no-Client case; a connected Client may independently suppress visual display. Configuration snapshots require a nonempty `notificationProfile` bounded to 16 KiB of UTF-8; the Client admits only a valid canonical toast policy together with valid keys. Public notification, Session configuration, check, failure and catalog documents use version 1. Existing native Windows [notification ownership](../../apps/orchbee/docs/windows-notifications.md) governs effects and shutdown.

The command launch-options schema admits a bounded `pluginPanel` selector only on `tab.create` and `panel.split`, excluding explicit launch/profile fields. Rust and TypeScript share selector and conflict cases in the command conformance corpus. This is a matched-cohort extension; it does not add a new wire kind or admit child/Workspace plugin launches.

The same launch options admit nullable `machine`, `local` for this computer or a machine of the
Session's own catalog. On `workspace.launch` the Server validates the directory and starts the
Workspace's terminals on that machine's remote node instead of this computer, and commits the
Directory with that `machine`; without it the Workspace runs on this computer. On `tab.create`,
`panel.split` and a `child` `panel.create-terminal` it names where the new terminal runs, which a
Client sends only to a Server that lists `machine-placement`; without it the terminal takes its
parent's machine: a new Tab its Workspace's, a copy its source Tab's, a split its Tab's and a child
its Panel's primary terminal's. An `unbound` target refuses it, since that Presentation starts again
on its own machine. The cases live in the
[machine corpus](v1/workbench-command-machine-conformance-v1.json), which both command bindings
check, so the sealed command corpus keeps its bytes.

Three actions change the machine a level uses, sent only to a Server that lists
`machine-placement`, with their cases in the same machine corpus. `workspace.set-machine
{workspaceId, machine}` places the Workspace's later terminals on `machine` and answers
`workspace-primary-directory-accepted` with the Directory the Server chose there; running terminals
stay where they run. The `tabs.configure` operation `set-machine {tabId, machine}` does the same for
one Tab, where a required nullable `machine`, null or its Workspace's, makes the Tab follow its
Workspace again; it answers `tabs-configured`. `panel.set-machine {terminalContextId, tabId,
panelId, presentationId?, machine, geometry}` starts the Panel's main terminal, or the child
`presentationId` names, again on `machine` in a fresh Presentation in its place, stops the one it
replaces and answers `panel-terminal-created`; `panel.set-machine-if-idle` does so only while the
Server's own evidence shows that terminal runs nothing beyond an idle shell, and otherwise rejects
with `confirmation-required`, changing nothing. A terminal that already runs on `machine` answers
`unchanged`, except a terminal on this computer (`local`) that runs on a Terminal Host older than
the Session's Worker after its moves left it there: either action starts it again on this computer
in its folder on the Session's version and stops the one it replaces, as for any other machine. The
[remote node owner](../../apps/orchbee-server/docs/workspace-terminal-directory.md#remote-nodes)
defines the folder each change chooses and what it refuses.

The same launch options admit `agentStart`, one canonical provider id from the closed startable Agent catalog (`#/$defs/agentStartProvider`), on `tab.create`, `panel.split` and `workspace.launch`; it is refused beside `pluginPanel` and on an `unbound` target. The Server resolves it to the command the new shell runs first; no request carries command text, and aliases or report labels select nothing. The command corpus covers the three creations, an alias, a free command string, the plugin conflict and the `unbound` refusal. A Worktree Create intent admits the same id as optional `agentStart` for the first shell of the Workspace it launches, against its own copy of the catalog (`workbench-worktree.schema.json#/$defs/agentStartProvider`); explicit null, a command string and the field on Open are refused, and the Worktree corpus covers each.

#### Agent start choices and first message

With the `client-server` capability `agent-start-choices`, the launch options of `tab.create`,
`panel.split` and `workspace.launch`, and a Worktree Create intent, accept `agentChoices` beside a
non-null `agentStart`: what a person chose for that one run of the Agent. It holds a `model`, an id
the Agent's `start-options` [lookup](#agent-lookups) listed, its thinking effort included, 1 to 128
letters, digits and `._:/@+=-`, the first a letter or a digit; a `mode`, `default`,
`accept-edits`, `auto` or `plan`; and a `conversationId`, an earlier conversation for the Agent to
continue, as its `conversations` lookup lists one. Each is required and null keeps what the
Agent's configured launch arguments give. The Server passes each choice as an option of that run's
first command, in place of the same option among the configured arguments, and writes none of them
to the Agent's settings; a chosen mode, the default one included, also leaves out the configured
auto-approve flag, as a configured mode does. A choice the Agent's `start-options` lookup does not
list among those it `takes`, or a mode it does not list among its `modes`, fails the command as an
invalid payload.

With the capability `agent-start-message`, the same places accept `agentMessage` beside a non-null
`agentStart`: the person's first message, a `kind` and a `text` with the bounds of a Panel Agent
interface text, of which a Server that does not list `agent-interface`, one of 0.1.0-beta.35, takes
at most 6,144 bytes. `send` sends the text once the Agent takes a message, and `draft` puts it in
the Agent's prompt box and sends nothing. The Server holds the text in memory only, types it with
every check of the `interface-act` intent `send`, and tells how it stands in the Panel Agent
`interface` stream; for an Agent whose screens it does not read, the command fails as an invalid
payload. In launch options an explicit null equals omission; in a Worktree Create intent, as for its
`agentStart`, an explicit null is invalid. Either field without `agentStart` is invalid, and a
Worktree Create that reuses a Workspace starts nothing and drops both. The
[Server](../../apps/orchbee-server/docs/agent-interface.md#agent-starts) owns each Agent's option
spellings and the delivery. Shared conformance cases in
`workbench-command-agent-start-conformance-v1.json` and
`workbench-worktree-agent-start-conformance-v1.json` cover the choices, the message, the bounds and
the refusals.

#### Agent drafts

With the `client-server` capability `agent-drafts`, which a Server lists only beside
`agent-start-choices` and `agent-start-message`, the launch options of `tab.create` and
`panel.split` accept `agentDraft`, serialized only when true, beside a non-null `agentStart`: the
new Tab or split then holds a draft of that Agent's start instead of starting a terminal.
`agentChoices`, `cwd` and `machine` may stand beside it; a non-null `agentMessage`, `pluginPanel`
or `pluginContext`, any `environment`, a true `closeOnExit`, and a non-null `launch` or `profile`
on the command may not, and `workspace.launch` and `panel.create-terminal` refuse it. The Server
places the Tab or split as for any creation, reserves no terminal, starts no process, and answers
`tab-created` or `panel-split-created` with the terminal outcome `held`.

The new primary Presentation carries `agentDraft`: the startable `providerId`; `choices`, required
and nullable, the [`agentChoices`](#agent-start-choices-and-first-message) its start passes;
`directory`, the absolute folder it starts in, or null for the folder a new Tab of its Workspace
starts in; and `machine`, where it starts, which the creation names or takes from its parent as a
terminal would. A draft never holds what a person writes for it; that text stays in the window that
typed it. The files that go with that text are stored on the draft's machine before the start, by a
[terminal file transfer](../client-server/README.md#terminal-file-transfer) that names the
Presentation. `agentDraft` requires a null `binding` on a Panel's primary Presentation and stands
beside no `launchFailure`, `launchProgram`, `agentNotResumed`, `agentStartFailure` or `machine` of
the Presentation. A Server sends it only to a Client whose answer lists `agent-drafts`; any other
Client sees an unbound Presentation. The TUI shows a draft and closes it, and starting one needs a
GUI window for now. A draft's Panel moves, groups and closes as any Panel, its close leaves nothing
behind, and `tab.close-if-idle` and `panel.close-if-idle` count it idle.
`panel.create-terminal` refuses a child of a draft's Panel, and `panel.set-machine` and
`panel.restore-terminal` refuse a draft, each with `rejected/panel-unavailable`. A layout template
and a Tab duplicate keep a draft as they keep any terminal, by its label, so they start a shell in
its place.

`panel.update-agent-draft {terminalContextId, tabId, panelId, presentationId, draft}` replaces a
draft's Agent, choices, folder and machine together, `draft` having the shape of `agentDraft`. The
Server decides it against the current draft rather than the expected revision, so the last update
wins: it answers `agent-draft-updated` with the revision that holds the draft, the current one when
nothing changed, or `rejected/panel-unavailable` once the Presentation holds no draft. Choices the
Agent does not take fail it as an invalid payload, as for a creation. An expected revision whose
answers the Server [no longer retains](../../apps/orchbee-server/docs/workbench-authority.md#commit-and-replay)
is `rejected/revision-mismatch`, since the command may be a replay of one that already ran.

`panel.start-agent-draft {terminalContextId, tabId, panelId, presentationId, draft, geometry,
agentMessage}` starts a draft in place; `agentMessage` is an
[`agentMessage`](#agent-start-choices-and-first-message) or null. The Server first makes `draft`
the draft, as an update would, so the start uses what its sender showed; then it binds the same
Presentation, in the same Panel and Tab, to a new terminal of `geometry` that starts the Agent as a
creation with that `agentStart`, `agentChoices`, `cwd`, `machine` and `agentMessage` would. It
decides against the current draft, with the same bound on the expected revision: it answers
`panel-terminal-created` with the launch outcome,
`panel-terminal-pending` until that is known, or `rejected/panel-unavailable` once the Presentation
holds no draft. While its terminal runs, the Presentation holds no `agentDraft`; with
`agent-new-conversation`, it carries the [`newConversation`](#projection) that names it
until the Agent's run ends.

A start goes back to its draft as follows:

- A launch that starts no terminal, `unavailable` or `failed`, leaves the Presentation holding the
  draft it started from.
- With an `agentMessage` of kind `send`, until the message is `delivered`, when the Agent does not
  start (`not-found`, `unsupported-shell`, `prompt-unconfirmed` or `terminal-too-old`), exits
  (`exited`), or a person stops the start with the intent `stop` (`stopped`), the Server ends the
  terminal it started and the Presentation holds that draft again. Its `interface` stream then
  answers with a null `binding`, an `absent` interface and that `start`, `failed` with its reason;
  after `not-found` and `exited`, `start.rows` holds the terminal's last screen.
- A message that fails while the Agent still runs leaves the Agent running: the conversation goes
  on, and the Client gives the text back to its composer, as for any send.
- With kind `draft` or a null `agentMessage`, once the message failed as `person-typed`, since a
  person uses the terminal then, and after `delivered`, the terminal stays, as after any Agent
  start.

A checkpoint keeps each draft's Agent, choices, folder and machine, and a restart restores it as
the same draft, which never starts by itself; a start's state, reason and rows are never kept.
Shared conformance cases in `workbench-command-agent-draft-conformance-v1.json` cover the creation,
both actions, their outcomes and the refusals, `workbench-agent-draft-conformance-v1.json`
covers the Presentation, and `workbench-new-conversation-conformance-v1.json` covers its
`newConversation`.

#### Child terminal actions

With the negotiated `child-terminal-actions` capability, `panel.create-terminal` accepts an optional non-null `target.agentStart` on its `child` target. It starts the selected Agent as the child shell's first command. The capability also admits a non-null `presentationId` on `panel.close` and `panel.close-if-idle` to close exactly one child. Omission keeps the original Panel scope. An explicit null is invalid. A Client connected to an older Server can still create an ordinary child terminal.

#### Child terminal label

With the negotiated `child-terminal-label` capability, the `child` target of `panel.create-terminal`
accepts an optional non-null `customLabel`, the name a person chose for the new child terminal. It
has the `panelCustomLabel` shape, already trimmed, and the Server stores it as the child
Presentation's `customLabel`, as `panel.rename` stores a Panel's, so it names the child over any
title its program sets; `label` stays the creation label. An explicit null is invalid. Its cases
live in the
[child terminal label corpus](v1/workbench-command-child-terminal-label-conformance-v1.json), which
both command bindings check, so the sealed command corpus keeps its bytes.

Plugin PanelGet/PanelFound reuse OBWP kinds 45/46 with closed membership facts and no new mutation permission. Rust additionally correlates the response Panel with its request; Panel selectors share the launch-option identifier rules.

Agent sidebar publication adds required nonempty `agentSidebarProfile`, capped at 32 KiB of UTF-8. Agent rows are no longer configurable, so the Server always publishes the fixed profile `{"rows":null,"rows_by_agent":{},"row_gap":0}` and the native Client does not read it; transport bindings still enforce the string and frame budget. Keys, notifications and the Workspace sidebar install atomically; a malformed Workspace sidebar profile retains all previous Client settings. Matched cohorts update together. Public configuration check, failure, Session configuration and catalog documents use version 1.

Physical title reads extend the closed Panel Agent contract with `titles`, at most
four exact physical bindings and one ordered observation per binding. Observations
are unavailable or observed with positive metadata revision and required nullable
title, capped at 64 KiB of UTF-8. Rust and TypeScript enforce unique presentation
IDs and byte bounds in addition to JSON Schema. The Session fences retained physical
identity before and after its Worker read. Titles do not alter report revision,
Agent sequence, source filters or Client seen state; no public CLI output version
changes. Matching private cohorts update together. Shared conformance cases cover
raw Unicode, clear, absence, nullability, revision, closed fields and bounds.

Published title reads add `presentation-titles`: at most 64 unique Presentation IDs
and one row per ID in request order. A row carries the Presentation's current
Workbench binding `{workerId, terminalId}`, the same value the snapshot holds and
null when the Presentation is unknown or unbound, and a title that is unavailable or
observed with a required nullable value. Observed values come from
`project_terminal_title` in `orchbee-workbench-protocol`, the one stripping rule the
Server and the TUI share: nonempty, free of control characters and at most 1 KiB of
UTF-8, a longer title cut at a character boundary and ended with `…`. The outcome
carries no Workbench revision, so a State stream of it changes only when a binding
or title changes, and a title change never advances the Workbench revision. A
Client compares a row's binding with its snapshot's binding for that Presentation
and ignores a row for another terminal. The Server answers from titles it already
holds and never waits on a Worker for this read. Rust and TypeScript enforce unique
IDs, the byte bound and an unavailable title for a null binding in addition to JSON
Schema. Shared conformance cases cover those rules, a launch binding in place of the
Workbench binding, nullability, the omitted revision, closed fields and bounds.

Routine confirmation reads and changes add three Panel Agent actions and two outcomes.
`confirmations` takes at most 64 unique Presentation IDs and answers one row per ID in
request order from what the Server already holds, without waiting on a Worker.
`confirmation-choose` takes one Presentation ID, the binding the Client expects and a
choice of `off`, `run` or `agent-type`; it sets whether Orchbee answers the routine
confirmations of the Agent in that terminal, and `agent-type` saves the setting for every
Agent of its type while `off` and `run` clear it. `confirmation-decline` takes the same ID
and binding and answers an offer with no; the Server then saves that it offers nothing
again, for any Agent. The `confirmations` outcome carries the rows, and
`confirmation-chosen` carries the Presentation's row after a choice or a declined offer
took effect. Neither outcome carries a Workbench revision, so a State stream of them
changes only when a row changes. A row carries the Presentation's binding or null and a
confirmation view or null; the view is null when no Agent Orchbee can answer runs in the
terminal. A present view needs a non-null binding and carries a trimmed Agent label of at
most 64 UTF-8 bytes, the choice, `offer` (true only while the choice is `off`), a closed
`wait` reason or null, `pressed` or null, and `stopped`. `pressed` has a serial from 1 to
4294967295, a `command`, `create` or `edit` kind, and text of 1 to 512 UTF-8 bytes
without control characters. Rust and TypeScript enforce unique IDs, the byte bounds and
the binding rule in addition to JSON Schema. A Client sends these actions only after the
Server's handshake answer lists the `client-server` capability `agent-confirmation`.
Shared conformance cases in `workbench-panel-agent-confirmation-conformance-v1.json`
cover the actions, the outcomes, each choice, a pressed text and the rejected shapes.

`quota-resumes` and `quota-resume-choose` tell a Client whether an Agent goes on by itself after the
usage limit it stopped at, and take a person's word about that limit, in the shape and under the
rules of the confirmations above. A row's `resume` is null while its terminal shows no limit to go
on after. `offered` sends nothing unless a person asks, `waiting` goes on at `resumesAt`, `held` is
due and lets the person at the terminal go first, and `in-use` and `failed` say that it was given up,
the first since somebody used the terminal until then. `sends` is the prompt, or null where the text
in the Agent's input box goes as it stands. A choice names the binding and the `resumesAt` the
person saw and holds for that limit alone; `not-found` says that the limit is gone. `hide` takes the
row away for every Client, except while something is going to be sent. A Client sends these actions
only after the Server's handshake answer lists the `client-server` capability `agent-quota-resume`.
Shared conformance cases in `workbench-panel-agent-quota-resume-conformance-v1.json` cover them.

`completion-acknowledge` takes one Presentation ID and the binding the Client expects, and
marks the finished turn of the Agent in that terminal as seen, as typed input accepted there
does: a completion awaiting input becomes acknowledged until the Agent's state changes, and
provider status and its unread sequence stay unchanged. The `completion-acknowledged` outcome
carries the Presentation ID, its binding and `changed`, false when no completion awaited
input. A Presentation without a terminal fails `unbound`, and another terminal than the
expected one `binding-changed`. A Client sends it only after the Server's handshake answer
lists the `client-server` capability `agent-completion-acknowledge`. Shared conformance cases
in `workbench-panel-agent-completion-conformance-v1.json` cover the action, both outcomes and
the rejected shapes.

`typed-start` takes one Presentation ID, the binding the Client expects and a startable
`providerId`, and has the Server start that Agent in the Presentation's terminal, which already
runs: the Server types the start a creation would give a new shell there, with the person's launch
settings, once, at an idle prompt its Host confirms as fresh and empty, and never into a running
program. The request carries no command text. The `typed-start-accepted` outcome carries the
Presentation ID and its binding and says only that the Server took the start: nothing is typed
yet, and a start that types nothing, or whose Agent is not found or exits at once, follows as the
Presentation's `agentStartFailure`, as a creation's does. A Presentation without a terminal fails
`unbound`, another terminal than the expected one `binding-changed`, and a terminal that does not
answer, launch settings that cannot be read, or a start already under way in that terminal
`unavailable`; nothing is taken then, and no fact follows. Its `providerId` uses the same closed
startable catalog as a creation's `agentStart`, so this schema keeps its own copy of that enum. A
Client sends it only after the Server's handshake answer lists the `client-server` capability
`agent-typed-start`. Shared conformance cases in
`workbench-panel-agent-typed-start-conformance-v1.json` cover the action, its outcome and the
rejected shapes.

`conversation` takes one Presentation ID and names the record the Agent in that terminal writes now,
which a Client follows while it shows that conversation, and by which the CLI tells the terminal a
command of the Agent runs in. The `conversation` outcome carries the Presentation ID and either
`located`, with the provider (`claude-code`, `codex` or `antigravity`) whose record format it
follows, the Agent's own conversation ID of 1 to 128 ASCII letters, digits, `-` and `_`, the
record's absolute path on the terminal's machine, the folder that holds its parts or null, `agent`,
which says where the Agent is, `agentStartedAt`, the Unix milliseconds, 1 to 2^53 − 1, at which the
Agent's process started by the clock of the terminal's machine, which also times the record, or null
when the Server cannot tell and while the Agent is not in the conversation, and `earlier`, up to 16
parts of other conversations' records that a conversation forked from them goes on from, the oldest
first: each the other conversation's ID, its record and folder, and the `bytes`, 1 to 2^53 − 1, that
its record's start took when it was forked, whole lines. A conversation forked from another whose
Agent keeps only its own steps in its record has them, and before its own first message its `record`
is null. The optional `alsoOpenIn`, only while the Agent is `here`, says where another run of the
same Agent that opened the conversation first has it open too, so that neither knows what the other
is sent: `presentation` with its `presentationId`, or `outside` for a terminal the Session does not
hold, where the machine's system tells of one. The optional `endsAt` says where a conversation ends
whose records may go on with steps it no longer has, while nothing came in it since its person went
back in it or it was forked, by an Agent whose record tells of that only with the next step: the
last `step` it has, 0 to 2^32 − 1 as its records count them, and the `bytes`, 0 to 2^53 − 1, that
its own record held then, 0 without one. A longer record tells by itself where it goes on from. Else
the outcome carries `absent` with a closed reason: `no-agent`, `returning` while the Agent comes
back to a conversation without a record, `unsettled` while the Server has yet to see whether an
Agent runs there, `unsupported-agent`, `not-started` before the Agent's first message, `deleted`
while the Agent stays in a conversation the person deleted, `not-found`, `shared-directory` while
another run of the same Agent works in the same folder, and `other-machine` for a terminal on a
machine whose Agents' files this Server cannot read, as for every other machine than its own while
the Client's handshake does not name `agent-conversation-machines`. Where another machine is out of
reach, the outcome stays what it was last, or `unsettled` before there was one.

A located conversation's `agent` is `here` while the Agent runs in the terminal and is in the
conversation; `returning` from the restart after which the Session
[resumes](../../apps/orchbee-server/docs/agent-session-resume.md) the conversation there, the
`reopen` intent that opens it again, or the start of a draft whose `choices` name it, until the
Agent has opened it, also before anything was typed;
`left` once the Agent left the terminal, while none runs there; and `unsettled` for the few seconds
the Server may take to see which of them holds, as after it started, or after it lost the Worker of
the terminal. A stream goes on naming the conversation it named last after the Agent left. One that
has named none names the action's optional `last`, a `provider` and `conversationId` as an earlier
outcome gave them, which a Client passes to show the conversation it last knew the terminal's Agent
to be in; where that has no record any more, the outcome is `absent` with `no-agent`. What a Client
showed before an `unsettled` answer stands until the next one. A Client that reads a `returning`
answer for a Presentation whose resume waits for a Client to view its terminal counts as viewing it.

With `subagentId`, a conversation ID of the same form, the outcome names the record of that subagent
of the conversation the Agent writes now instead, with the subagent's own ID and folder and the same
`agentStartedAt`, and only while the Agent's own files show that this conversation started it;
otherwise it is `absent` with the conversation's reason, or `not-found`. Codex and Antigravity CLI
keep a subagent's record apart, a subagent's own subagents included; Claude Code's lie in the
conversation's folder. Each path is 1 to 4,096 UTF-8 bytes without NUL. The outcome carries no
Workbench revision, so a State stream of it changes only when the Agent moves to another record,
leaves, comes back or starts again, or the reason changes. The Server answers it only on a stream
that stays open, and only to a Client whose handshake answer lists the `client-server` capability
`agent-conversation-record`; the answer names files and never carries their content. Rust and
TypeScript enforce the byte bound in addition to JSON Schema. Shared conformance cases in
`workbench-panel-agent-conversation-conformance-v1.json` cover the action, each provider, each
`agent`, each reason, the bounds and the rejected shapes.

`started-by` takes the Presentation ID of an Agent's terminal, the binding the Client expects and
the Presentation ID of the terminal whose Agent started it, another one. `agent start` sends it, and
the started Agent may not be seen yet. The `start-recorded` outcome carries the Presentation ID and
its binding. It fails `not-found` where no Agent runs in the starter's terminal, `unbound` for a
Presentation without a terminal, and `binding-changed` for another terminal than the expected one.
The Session keeps the start until either Agent leaves its terminal.

`last-answer` takes the same two Presentation IDs and gives the starter what the Agent it started
answered last. The `last-answer` outcome carries the Presentation ID and either `given`, with the
`text` of the message the Agent's last finished turn ended with, 1 to 65,536 UTF-8 bytes as the
Agent wrote it, and `omittedBytes`, how much of its end was past that bound; or `absent` with a
closed reason: `not-starter` where the Session knows of no such start, `unsupported-agent` where
nothing reads that Agent's own record, which is so for all but Claude Code, Codex and Antigravity
CLI, `unfinished` while its last turn goes on, was stopped or failed, `not-found` where no record or
answer is found, and `unreachable` where the terminal's machine did not answer within ten seconds.
The Server reads the record only for this request, in no stream, and keeps nothing of it.

`message-arrived` takes the Presentation ID of the terminal whose Agent runs a wait, and its outcome
of the same name carries that ID and `arrived`: whether a message came to that Agent within the last
20 seconds that no such answer told of yet. A message is text that a `terminal.send` typed and
submitted while the Agent worked. One that comes to an Agent at rest begins its next turn, and
Claude Code and Oh My Pi read one while their command goes on, so neither is told. The Server keeps
the time of the last one alone.

`directories` takes up to 64 unique Presentation IDs. Its outcome of the same name has one row for
each, in that order, with the folder of the Presentation's terminal on that terminal's machine, or
null while the Server knows none. The folder is the one the Server last sampled, so no machine is
asked for it.

A Client sends any of these only after the Server's handshake answer lists the `client-server`
capability `agent-orchestration`. Rust and TypeScript enforce the byte bound in addition to JSON
Schema. Shared conformance cases in `workbench-panel-agent-orchestration-conformance-v1.json` cover
the actions, their outcomes, each reason, the bound and the rejected shapes.

`interface-act` takes one Presentation ID, the binding the Client expects, one `intent` of a person,
which carries what the person saw when they decided, and optional `knownTexts`. The intents are:

- **Messages**: `send` a `text`, which one that starts with `/` or `!` makes a command of the Agent's
  or one for the person's own shell; `draft` a `text`, which takes the place of what the Agent's prompt
  box holds and is not sent; `send-now`, which sends the waiting messages into the running turn,
  `take-back`, which takes them out of the queue again, `stop`, `compact` and `clear-input`, which
  empties the prompt box, nothing.
- **What the Agent asks**: `answer` a `question`, an `option` from 1 to 9 and its `label`;
  `answer-many` a `question` and the 1 to 9 options `chosen`, each an `option` and its `label`;
  `write-in` a `question` and a `text`; `skip` a `question`; `choose` a `dialog`, one of `command`,
  `file-write`, `file-edit`, `file-access`, `tool` and `other`, its `title`, its `subject` as 0 to
  128 rows, an `option` and its `label`; `approve`, `deny` and `open-request`, which opens the page of
  a sub-agent whose request the prompt box shows only in part, that sub-agent's `name` and its
  `call`; `review` 1 to 16 `decisions`, each the `name` of another file the Agent wrote for the
  person and whether to `approve` it, which the Agent takes together; it asks no more about any
  other that waits.
- **How the Agent works**: `mode` the `mode` to work in, `default`, `accept-edits`, `auto` or `plan`;
  `open-models` and `close-models` nothing; `choose-model` the `label` of a model in the open list
  and an `effort` it offers, or null for the one the list puts it at.
- **Conversations**: `new-conversation` and `open-conversations` nothing; `resume` the
  `conversationId` of an earlier conversation, as `conversation` names one. `go-back` takes the
  conversation back to before a `message` of the person's and leaves files as they are: its text, or
  where not `whole` the beginning of it, how many messages come `later`, and how many of those say the
  `same`, which are no more. Its words are in the Agent's prompt box then. `reopen` opens the Agent
  again in the terminal it exited in: the `conversationId` of the conversation to open it in, or
  null for a new one.
- **Pages the Agent shows in its prompt box's place**: `press-key` the `page`, which is its title as
  read or empty where it scrolled past it, a `key` the page names among its actions, `pgup` or
  `pgdown` for the rows before and after those it shows, or `back` for what was opened last on it,
  and the choice `row` the key acts on, its `text` and how many choices or buttons `above` it have
  the same words, or null; `enter` also presses a button `row`, whatever the actions of the page say.
  While the page asks something only the keys of its `ask` go, with `row` the choice
  it asks about, or null where it asks about itself. `open-tab` the `page` and a `tab`; `fill-field`
  the `page`, the `text` its field shall hold, which may be empty, and the `field` of its form that
  is meant, its label as `text` and how many `above` it have the same one, or null for a page whose
  only field is no form's; `close-page`, which leaves every page, nothing.
- **Beside a turn**: `stop-task` the `command` a background task runs and how many running ones
  `above` it run the same; `close-side-question` nothing.
- **Ending the Agent**: `control-c`, the person's Ctrl+C at it, `again`, true where they did nothing
  else in the conversation since their last one; `disarm-exit`, which takes back that the next one
  ends it, nothing. A Client sends either only where the handshake answer lists `agent-exit-hint`.

A text is 1 to 131,072 UTF-8 bytes, not blank, with no control character but a tab or a line break,
and so is a `call`, which may hold a whole script, but without tabs; every other string is 1 to 4,096
UTF-8 bytes, not blank, with no control character, and a key 1 to 16 printable ASCII characters.
`knownTexts` are up to 16 texts the Client holds itself and knows the prompt box or the queue to
hold, which come to at most 131,072 bytes together, by which the Server tells one the screen shows
only in part.

The Server types the intent's keys into the Agent one at a time, each only while the screen still
shows what it was decided on, and the `interface-acted` outcome carries the Presentation ID, its
binding and a `result`: a `status` of `confirmed`, `refused` (the key that settles the intent was not
typed) or `unknown` (it may have been typed and its effect did not show), and a closed `reason` that
is null exactly when the intent was confirmed: `unknown-screen`, `state-changed`, `draft-present`,
`unsupported`, `terminal-too-old` (the terminal still runs on an older Orchbee, which types no key
this way), `person-typed`, `agent-gone`, `not-delivered`, `no-effect`, `busy`, `turn-running` or
`unknown-command`. It also carries `displacedTexts`, the person's own texts the intent took out of
the prompt box or the queue, whatever its result, under the bounds of `knownTexts`, and `answer`,
what the Agent printed for a command that opened nothing, 1 to 16,384 UTF-8 bytes, or null. `reopen`
types one line into the shell instead: it is `confirmed` once the Agent runs there, and refused as
`state-changed` while another program runs in the terminal, `not-delivered` where the shell did not
come to wait for a line, `unsupported` where the Server cannot tell that it does, and `no-effect`
where the shell waits for the next line and no Agent runs. A draft
in the prompt box makes room for a message that way, so it refuses one as `draft-present` only where
the box shows a part of it as a mark that no known text tells, or it is too long to take out. There
`take-back` leaves a message in the box too. The Server puts these texts only into the answer to the
Client that sent the intent, keeps them nowhere and logs none of them.

A Presentation without a terminal fails `unbound`, and another terminal than the expected one
`binding-changed`. A Client sends the action only after the Server's handshake answer lists the
`client-server` capability `agent-interface`. Rust and TypeScript enforce the byte bounds and
the result's agreement with its status in addition to JSON Schema. Shared conformance cases in
`workbench-panel-agent-interface-conformance-v1.json` cover each intent, each status, the bounds and
the rejected shapes.

`interface` takes one Presentation ID and reads what the Agent in that terminal shows now, for a
Client that draws it as cards while it shows that conversation. The `interface` outcome carries the
Presentation ID, its binding or null while it has no terminal, and an `interface`: `read` with a
`surface`, `unknown` when the screen is not one the Server reads whole, with whether it shows a part
of a sub-agent's `request`, which no intent answers or closes, `pending` while no fresh
reading is at hand or the screen is blank, or `absent` with a closed reason, `no-agent` or `unsupported-agent`; `read` and
`unknown` need a binding, and carry the `size` of the terminal the screen was read in, its `columns`
and `rows`. An Agent leaves out of a small window rows a person has to see, such as options of a
question, so a Client whose person looks at the conversation instead of the terminal gives that
terminal room while no other Client controls it. A surface is one of:

- `main`, the prompt box: whether the Agent is `busy`; the `draft` in the box, or null, with its
  `text`, null where the box shows only part of it, and the one from before while an intent is under
  way there, whose own typing is none; up to 16 `queued` messages, each the `text` of its first line
  as far as it is drawn, whether the message is `cut` there and whether the Agent is `sending` it
  now, with the commands for the person's shell that wait too, which come first and are drawn without
  their `!`; `reviews`, how many files wait for the person's review; a `subagent`'s request as its `name`,
  `tool` and `call`, or null; the Agent's `mode` and its `model` as drawn, each null where the
  screen does not tell it; its list of `models` while that is open, else null: 1 to 64 `choices` in
  the order drawn, each with a `label` of its own, a `description` or null, whether it is `current`
  and whether it is the one `marked`, whether the list holds `more` than the terminal shows, up to 9
  `efforts` the marked model offers and the `effort` it stands at, null exactly when it offers none,
  and `writesSettings`; a `sideQuestion` while one shows; how the last turn `ended`, while the Agent
  says above the box that it did not finish, `interrupted` by a person or `failed` with the `text`
  of an error and the `step` it ended the turn at, as the Agent's own record of the conversation
  counts steps, or null; and a `retry` while the Agent waits to ask its model again, whose service
  failed, with the `attempt` that failed last, the `attempts` after which it gives up, and the
  `seconds` until the next, null where the screen has no room for them; `atWork`, where the
  screen tells it, how many `subagents` work on their own or wait for the person and how many
  `tasks`, which are commands and repeating schedules, go on in the background; and `shells`, where
  there are any, the last 16 commands in sight that the person ran in their own shell from the prompt
  box, each the `command` without its `!`, its `state`, which is `awaited` while it runs and what the
  person sends waits for its end, `running` while it runs beside the conversation, or `ended`, and
  once it has, up to 16 KiB of what it printed as its `output`, empty where that is nothing, with how
  many lines are left out before it (`hidden`); and a `reply` while the Agent writes an answer: up to
  64 KiB of its `text` so far, in Markdown, and its `step`, as the Agent's own record of the
  conversation counts steps, which holds the answer once it is whole. It is read from the Agent's own
  files rather than its screen, and only for a connection that shows the conversation too, with a
  `conversation` stream of the Presentation open; and `compactsAt`, where the Agent's own files tell
  it, the tokens past which the Agent compacts a conversation with its `model` by itself.
- `dialog`, one of the kinds `choose` names, with its `title`, its `subject` and what it shows of it
  as `detail`, each 0 to 128 rows, the `question` it asks and its `options`, and, only where the
  Agent says why it asks, that `reason`.
- `question`, `index` of `total`, both from 1 to 255 and `index` at most `total`, with its `question`
  text, whether it takes several options (`multiple`), its `options`, whether it is `skippable`,
  its open field for an answer of one's own (`writing`) with its `text`, empty where it holds nothing
  and null where it shows only part of it, or null, and a `sideQuestion` while one shows above it.
- `trust`, with 1 to 128 rows of `subject` and its `options`, which a `trust` intent answers.
- `page`, a page the Agent shows in its prompt box's place, one of its own that a command opened or
  its list of earlier conversations: its `title`, a `note` beside it or null, up to 16 `tabs`, one at
  most `current`, its `field` or null, with the `text` in it, its `hint` or null, whether it searches
  the page (`search`) and whether `fill-field` can fill it (`fillable`), the up to 64 fields of the
  `form` in which it asks for several values at once, each with its `label`, what the page says
  `about` it or null, the `text` in it, whether it may hold more than that (`cut`) and whether the
  page takes the form only once it holds something (`required`), up to 512 `rows`, the
  `window` of `first` to `last` of `total` rows it shows or null where it shows all, up to 16
  `actions`, each a `key`, its `label` and whether it acts on the marked row (`onRow`), what it asks
  before it goes on (`ask`), with the `question`, the words of the choice it is `about` or null where
  it is about the page, and the keys that answer `yes` and `no`, or null, and whether `close-page`
  closes it (`closable`), as it does unless only an answer leaves the page. A row is a
  `text`, a `heading`, a `choice`, a `detail` of the choice above it or a `button`; only a choice has
  a `value` beside it, is `checked` or not where it is on or off, or is `nested`, offered by the open
  one above it, and the one `marked` row is a choice, or a button while it has the focus.
- `subagent`, a sub-agent's own page, with its `name` or null and the `request` it waits on or null.

Each surface that asks has 1 to 9 options in the order drawn, each with a `number`, null only where
the Agent draws none, a `label`, a `meaning` of `allow`, `allow-in-conversation`, `allow-always`,
`deny`, `deny-in-conversation`, `deny-always`, `write-in`, `trust` or `exit`, or null where the
Server does not know it, `writesSettings`, true for an option that writes the Agent's own settings,
and `checked`, null but in a question that takes several. Options of a dialog or a question are
numbered from 1 in order; a trust prompt's are all numbered or all not. Texts and other strings
follow `interface-act`'s bounds, so each word can name an intent.

A `sideQuestion` is one the person asked beside the conversation and the Agent answers outside it, so
that no turn holds it and later turns do not take it into account; it is absent otherwise. It has the
`question` the person wrote, without the command that asked it, an interface text, as the Agent's own
record holds it where that record holds the question the screen shows, else as the screen draws it;
its `state`, `answering` while the Agent works on the answer and `answered` once it shows it; and the
`answer` as that record's Markdown, 1 to 65,536 UTF-8 bytes with no control character but tabs and
line breaks, or null: while the Agent answers, and wherever the Server does not read the answer whole
from the record, as before the record holds it, past that bound, or for a Client the `conversation`
action denies. The Server reads that record only for a stream of such a Client while it stays open,
keeps nothing of it and logs none of it.

The answer carries words from the Agent's screen: the Server answers it only on a stream that stays
open, only to a Client whose handshake answer lists the `client-server` capability
`agent-interface`, reads the screen only while such a stream is open and logs none of it.
Rust and TypeScript enforce the byte bounds, the numbering, the one mark of a list or a page and the
binding rule in addition to JSON Schema. Shared conformance cases in
`workbench-panel-agent-interface-surface-conformance-v1.json` cover the action, each surface and
reading, the bounds and the rejected shapes.

With the `client-server` capability `agent-screen-rows`, an `interface` also carries rows of the
Agent's screen, for a Client that shows them as text. A `read` one has `statusLine`, the 1 to 24 rows
of the status line the person has the Agent draw at the foot of its screen, absent where it draws
none. An `unknown` one has `screen`, the rows the terminal shows, the last 200 where it has more, and
`version`, the Agent's release such as `1.6.4`, absent where the Server does not know it. A row is
its stretches from left to right, none where it is blank, each the `text` of one or more characters
drawn alike, its `foreground` and `background`, each an index from 0 to 15 into the colors of the
terminal's own theme or a `#rrggbb` color and absent where it is the terminal's own, and `bold`,
`dim`, `italic`, `underline` and `inverse`, absent where it is not. What the terminal hides reads as
blanks, and nothing else it draws is told. The rows of one `interface` hold at most 64 KiB of text,
which is 200 rows of 320 ASCII characters, and 1,024 stretches, with which they take at most half of
what a result may; a screen that has more is given its upper rows without their colors, then without
those rows. Cases in `workbench-panel-agent-screen-rows-conformance-v1.json` cover them.

With the `client-server` capability `agent-exit-hint`, a `read` or an `unknown` one also has
`exitArmed`, true while the next Ctrl+C ends the Agent, as it does at some once a first one went in,
and absent otherwise. The Agent says so on most of its screens; on the others, as where the person's
status line has the place of that, the Server tells it from the keys it typed itself, and leaves it
out where it cannot.
`control-c` types the person's key, whatever the Agent shows, and is `confirmed` once it went in.
Any other key at the Agent takes back what the last one did there, but what the person goes on with
may never reach it. So with `again` false the Server types one first that does nothing else there,
unless it knows that nothing stands, and the person's own once nothing does. `disarm-exit` types
that one alone, and is `confirmed` once nothing stands, at once where nothing did. The Server types
`control-c` past its check of the screen where that cannot let it in or would hold it up, but not
one that might then end the Agent though `again` is false: that is `refused`. Cases in
`workbench-panel-agent-exit-hint-conformance-v1.json` cover all three.

With the `client-server` capability `agent-start-message`, an `interface` outcome also carries
`start`: the first message of the Agent's [start](#agent-start-choices-and-first-message) in that
terminal, or null while the terminal holds none, as after the Server started again. It has the
message's `kind`, `send` or `draft`; its `state`, `starting` until the Agent takes a message,
`waiting` while the Agent first asks the person something, such as whether to trust the folder,
`typing` while its keys go in, then `delivered`, `unsure` when its last key went in and its effect
did not show, or `failed`; and a `reason`, null exactly when it has not failed: `not-found`,
`exited`, `unsupported-shell`, `prompt-unconfirmed` or `terminal-too-old`, as the start's failure
names it, `stopped` after a person stopped the start, or `person-typed`, `draft-present`,
`state-changed`, `not-delivered` or `unsupported`, as `interface-act` names them; `person-typed`
tells of what a person typed once the Agent had shown its prompt box or the start's command had
ended, since anything before answers what is asked there. A failed message was never sent, so the
Client offers it to the person again; the outcome never carries its text. With the capability
`agent-drafts`, a `start` also carries `rows`, the terminal's screen in the Agent's place, in two
cases. While `starting`, they are what stands there now, where the start's command runs without the
Agent, as one that asks the person something first: once that stood still for a moment, or the
command has run for long. After `not-found` or `exited` in a start that [went back to its
draft](#agent-drafts), they are the screen as the Server last read it once the Agent was gone. They
come without leading or trailing blank rows, 1 to 100 rows, the last ones where the screen holds
more, each of at most 1,024 UTF-8 bytes with no control character. Where shell integration marks the
shell's prompts, the rows start after the last marked prompt above the output and end before the
prompt the shell showed after it; without marks they may include the shell's own prompt. The Server
holds them in memory only, for a bounded number of recent starts, sends them only on an open
`interface` stream of that Presentation, and drops them once the Agent shows, at the draft's next
start or a restart. A `delivered` `send` message that was one of the Agent's commands and opened
nothing also carries `answer`, what the Agent printed for it, as `interface-acted` does. Until the
message went in or failed, `interface-act` takes the intents that answer what the Agent asks,
`trust`, `choose`, `answer`, `answer-many`, `write-in`, `skip`, `approve`, `deny` and
`open-request`, those that act on a page it shows, `press-key`, `open-tab`, `fill-field` and
`close-page`, and `stop`, which stops the start; it answers `busy` to every other one. The
capability also admits the intent `trust`, which answers a `trust` surface with the option of its
`label` while the prompt still shows its `subject`. With the capability `agent-command-list`,
`interface-act` also takes `command`, which runs the Agent's command of that `name`, as its
`commands` lookup lists it without the slash, 1 to 64 letters, digits and `_:.-`, the first a letter
or a digit, with its `arguments`, an interface text or null; the slash, the name, a space and the
arguments come to at most 131,072 UTF-8 bytes. A command named `btw` with arguments asks those
arguments as a side question, which the Agent answers at once beside a running turn; one the Agent
does not know is refused `unknown-command`. Shared conformance cases in
`workbench-panel-agent-start-conformance-v1.json` cover the `start` member, its rows and answer, the
two intents, the bounds and the rejected shapes.

## Workspace Git status reads

[`workbench-workspace-git.schema.json`](v1/workbench-workspace-git.schema.json)
owns `workbench.workspace-git` and its `.result`, OBWP kinds 49/50, with independent
16 KiB pre-allocation caps. Observed replies retain Workbench revision and required
nullable branch/divergence; failures are denied/unavailable/not-found/source-changed/
timeout/malformed. Branches cap at 1024 UTF-8 bytes, counts at uint32, and a null
branch forbids divergence unless the reply names several `repositories`, which may be on different
branches. An observed reply may add `changes`, the lines uncommitted
changes add and remove as uint32 `added` and `removed`, absent while unknown and never
null; a Server sends it only to a Client whose handshake answer lists the `client-server`
capability `workspace-git-changes`. The [shared corpus](v1/workbench-workspace-git-conformance-v1.json)
checks closed shapes, nullable fields, byte/count bounds and exact identity, and the
[changes corpus](v1/workbench-workspace-git-changes-conformance-v1.json) the line counts;
bindings also enforce semantic constraints beyond structural JSON Schema. The
[Workspace sidebar owner](../../apps/orchbee/docs/machines.md#workspace-sidebar-model)
defines canonical directory/Worker fences, Git lifecycle and visible consumption.

Workspace sidebar publication adds required nonempty `spacesSidebarProfile`, capped
at 32 KiB independently of `agentSidebarProfile`. The configuration frame is 256 KiB
including JSON escaping; Clients validate all four profiles before installing any.
Public configuration check, failure, Session configuration and catalog documents use version 1.

## Workspace current directory reads

[`workbench-current-directory.schema.json`](v1/workbench-current-directory.schema.json)
owns `workbench.current-directory` and its `.result`, OBWP kinds 65/66. Identities and the
observed directory reuse the [Workbench definitions](v1/workbench.schema.json); failures are
denied/not-found/unavailable. An optional `panel` names a Panel and the Presentation the asking
Client shows in it; absent, the read is about the Workspace's first terminal. It is never `null`,
and the result echoes it. A request's optional `newWorkspace`, which only a Server whose handshake
answer lists `current-directory-home` admits, places a new Workspace beside this one, and an
`observed` outcome may add that machine's `home`. The
[shared corpus](v1/workbench-current-directory-conformance-v1.json) checks closed shapes, identities
and directory syntax, and the sealed corpus stays as frozen; the
[home corpus](v1/workbench-current-directory-home-conformance-v1.json) checks `newWorkspace` and
`home`. The bindings also enforce the 4,096-byte directory and 50 KiB result limits. The
[Server](../../apps/orchbee-server/README.md#workspace-current-directory-reads) owns which
directory answers.

## Session Agent catalog reads

[`workbench-agent-catalog.schema.json`](v1/workbench-agent-catalog.schema.json) owns
`workbench.agent-catalog` and its `.result`, OBWP kinds 75/76. The request's `action` is `current`
or `refresh`, which also asks for a new lookup; both answer with the catalog as it stands, and only
`current` opens a State stream, whose first frame is the current catalog and which sends one frame
per later revision. The optional `machine`, a placement, names whose Agents are asked for, and
without it they are the Session's own computer's; a Client sends it only after the Server's answer
lists `agent-conversation-machines`. Each machine has a catalog with revisions of its own, but the
list of `recent` Agents is the Session's. The first `current` for a machine whose Server has not
looked for its Agents answers `unavailable` while the machine does not serve, and never connects it;
`refresh` does, and reads as `running` meanwhile. An outcome is `current` with a `catalog` or
`failed` with `denied` or `unavailable`. A catalog carries a nonzero `revision` that advances on any change of its other
members; `startable`; `lookup` with `status` (`running`, `complete`, `failed`, `unsupported`) and a
required-nullable `checkedAt` in Unix milliseconds, 1 to 2^53 − 1; `recent`, at most 8 distinct
provider ids, newest first; and `agents`, one row per startable provider with `providerId`,
`productName`, `command` and `state` (`found`, `not-found`, `cant-check`, `checking`, `unknown`).
Provider ids reuse the `agentStartProvider` enum of the
[command schema](v1/workbench-command.schema.json). A provider that joined the catalog after a
release sealed it, so far only `doubao`, has a row and a Recent entry only for a Client whose
`client-server` answer lists its capability, `agent-provider-doubao`; any other Client reads the
catalog without it, as its own release did. A product name is control-free and never translated; a
command is the start command and its fixed arguments joined by one space, 1 to 128 visible ASCII
bytes and spaces, and no Client sends it back. The
[shared corpus](v1/workbench-agent-catalog-conformance-v1.json) checks closed shapes, vocabularies
and bounds, and the sealed corpus stays as frozen; the
[Doubao corpus](v1/workbench-agent-catalog-doubao-conformance-v1.json) checks catalogs with Doubao
CLI's row. The bindings also enforce one row per startable provider in catalog order, where a
provider that joined after the seal may have none, product names of at most 64 UTF-8 bytes, and the
32 KiB result limit; the request keeps the 16 KiB intent cap. The
[Server](../../apps/orchbee-server/README.md#agent-catalog) owns the lookup and publication.

## Agent lookups

[`workbench-agent-lookup.schema.json`](v1/workbench-agent-lookup.schema.json) owns
`workbench.agent-lookup` and its `.result`, OBWP kinds 93/94: what a conversation view asks of an
Agent before a run or beside one. The request's `lookup` names its `kind`, the Agent's `providerId`
from the `agentStartProvider` enum, the `machine` it runs on as a placement and the `folder` it
works in, and the Server answers it once. An outcome is the lookup's own or `failed` with `denied`,
`unavailable` (the machine or the Agent cannot be asked now) or `unsupported` (the Server does not
look this up for that Agent or machine).

- `start-options`, which a Client sends only after the Server's handshake answer lists
  `agent-start-choices`, answers `options`: `takes`, the [`agentChoices`](#agent-start-choices-and-first-message)
  members the Agent takes, in the order `model`, `mode`, `conversation`; `models`, in the Agent's
  own order, each with the `id` that `agentChoices.model` sends back, its `label`, its `family`,
  the label without the effort, its `effort` (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`,
  `max` or null) and whether it is the `default` model the Agent starts with, at most one, or null
  while the Agent's list could not be read, when only the Agent's own default can be had; and
  `modes`, those it can start in.
- `commands`, after `agent-command-list`, answers the commands the Agent's `/` takes: those built
  into the Agent's release, in its own order, then the person's own, by name. Each has its `name`
  without the slash, its `argumentHint` or null, its `kind` (`built-in`, `user-command`, `skill` or
  `plugin`) and its own `description` or null, always null for a built-in command, whose words are
  the Client's. Names are unique; `partial` says some of the person's own could not be read.
- `conversations`, after `agent-earlier-conversations`, answers the Agent's earlier conversations
  in that folder, newest first, the one a terminal runs now included: each `id`, which
  `agentChoices.conversationId` or the `resume` intent sends back, its `title` by the rule of a
  Presentation's `conversationTitle`, or null, `lastActive` in Unix milliseconds by the clock of the
  Agent's machine, and the optional `openIn`, where the Agent has it open now, as a located
  conversation's `alsoOpenIn` names it, a terminal whose Agent comes back to it included, and the
  optional `last`, what was said last in it, where the Server can tell: the start of the person's
  last `message` that is more than a slash command, or null where it lies further back than the Server
  read, and the start of the Agent's `answer` to it in Markdown, or null while there is none, never
  both null; `more` says older ones were left out, or may have been, where some of the Agent's records
  could not be read.

A title, what was said last, a description and an argument hint carry words from the Agent's or the
person's own files: the Server reads them only for a request, sends them only to the asking
connection and logs none of them, and a Client asks only while a conversation view is open. Strings
are control-free, but for the line ends and tabs of what was said last, and not blank: a label and a
family hold at most 128 UTF-8 bytes, an argument hint 128, a description 1,024, a title 512, and of
what was said last the message 1,024 and the answer 3,072, with at most 128 models, 256 commands and
200 conversations. Rust and TypeScript enforce the byte bounds, unique names and ids, the
newest-first order, null descriptions of built-in commands, at most one default model and the 256
KiB result limit in addition to JSON Schema. Shared conformance cases in
`workbench-agent-lookup-conformance-v1.json` cover each lookup, each failure, the bounds and the
rejected shapes. The [Server](../../apps/orchbee-server/docs/agent-interface.md#agent-lookups) owns
where each answer comes from.

## Session terminal-runtime reads

[`workbench-terminal-runtime.schema.json`](v1/workbench-terminal-runtime.schema.json) owns
`workbench.terminal-runtime` and its `.result`, OBWP kinds 77/78. The request names only the
Session; it opens a State stream, whose first frame is the current state and which sends one frame
per later revision. An outcome is `current` with a `runtime` or `failed` with `denied` or
`unavailable`. A runtime carries a nonzero `revision` that advances on each change and a `state`:
`serving` while a Worker serves the terminals, `reconnecting` while the Server replaces a lost one,
or `given-up` once its attempts failed, until a later one succeeds. To a Client whose `client-server`
answer lists `terminal-runtime-machines`, a runtime also carries `machines`: each machine whose
remote node serves none of the Session's terminals there now, at most 64 and each named once,
`reconnecting` while the Server reaches the node again, `disconnected` once a person disconnected
the machine, or `given-up` once the Server stopped reaching the node until a terminal is next
created there. To a Client whose answer also lists `terminal-runtime-machine-updates`, a machine may
also be `updating` while Orchbee is installed there, `needs-update` while its Orchbee is older than
this computer's and nothing installs it there by itself, `local-needs-update` while its Orchbee
is newer, or `held-by-session` while the machine hub this computer runs is older than the Server and
kept by the remote nodes of another local Session of an older version, whose update replaces it.
Only a `held-by-session` machine carries a `holder`: the `version` that Session's Server runs, or
the hub's own where it named no Session, 1–64 printable ASCII characters, and the `session` name
where the hub check named one. To a Client whose answer lists `terminal-runtime-hub-elevated` as
well, a machine may also be `hub-elevated` while an Orchbee running as administrator on this
computer started the machine hub, which refuses the Server's standard process until that Orchbee
ends and the hub closes after it. Any other Client reads each of them as `reconnecting`, without a
holder. A change of `machines` alone keeps the revision, which moves only with the state, so
a State stream frame with a revision already read can carry new machines. To a Client whose answer
lists `terminal-runtime-stops`, a runtime also carries `stops`: each Presentation whose terminal a
machine stopped for good, at most 1,024 and each named once, with the `machine` whose remote node
ran it and the `reason`: `reclaimed`, once that machine's person reclaimed the node, so its program
ended there, or `removed`, once a person removed the machine from the Session, whose node ended the
program while it served; either way nothing starts it again. A change of `stops` alone keeps the
revision as well. A Client sends the read
only to a Server whose `client-server` answer lists the
[`terminal-runtime` capability](../connection/README.md#generation-registry). The
[shared corpus](v1/workbench-terminal-runtime-conformance-v1.json) checks closed shapes, the
vocabulary and the revision bounds in Rust, TypeScript and JSON Schema, and the
[machine-updates corpus](v1/workbench-terminal-runtime-machine-updates-conformance-v1.json) the
three update states and the held one with its holder, and the
[hub-elevated corpus](v1/workbench-terminal-runtime-hub-elevated-conformance-v1.json) the elevated
one; the request keeps the 16 KiB intent cap, and
the result is bounded by its exact longest encoding, 142,487 bytes with 64 machines
`held-by-session`, each holder's version and Session name at their longest encoding, and 1,024
stops. Without
`terminal-runtime-machine-updates` the longest answer stays within 127,639 bytes, the bound of the
releases before it. The [Server](../../apps/orchbee-server/README.md#terminal-runtime) owns the
state.

## Session process reads

[`workbench-processes.schema.json`](v1/workbench-processes.schema.json) owns `workbench.processes`
and its `.result`, OBWP kinds 95/96: what runs in the Session's terminals on every machine. A Client
sends it only to a Server whose `client-server` answer lists `workbench-processes`. Its `action` is
one of:

- `watch`, the only one that opens a State stream: the first frame is the latest reading and each
  later frame a whole new one. The Server reads the machines only while such a stream is open, and
  a few seconds longer, so a window keeps it open only while it shows what it reads.
- `read`, answered once from readings taken after the request.
- `stop-service`, which ends the service on `port` that `process` serves, with the processes that
  only run it. `end-process` ends one process. Each names a process by its `pid` and the time it was
  `created`, in the units of its machine and as decimal text, which together never name a later
  process that was given the same identifier. Where the terminal's first program would end, and the
  terminal with it, the request says `endTerminal: true` or is refused `ends-terminal`.
- `forward`, which serves a machine's `port` on `127.0.0.1` of the Server's computer, on the same
  port or, where that is taken, on another, which `forwarded` names; and `unforward`. A forward is
  the Session's: it outlives the Client that asked for it, the machine's connection and an update.

A report is of one `view`. Its `machines` say how current each machine's part is: `current`;
`reading` until the reading that was asked for has come; `unsupported` where its Orchbee is too old
to say; or `unreachable` for one of the reasons a
[terminal runtime](#session-terminal-runtime-reads) names. A machine that is `reading` or
`unreachable` keeps what an earlier reading listed. `partial` says that some of it is left out. The
`ports` view lists the `services`, the `forwards` and, for a request with `others`, the other
holders of a port, none of which a request can stop. A holder that no terminal of the Session runs
is `outside` and names no terminal; its `command` keeps the folder of the script it runs, which
alone says whose it is. `program` and `command` are null together, where the machine does not name
the program. The `processes` view lists each terminal's processes. Times are Unix milliseconds by
the clock of the Server's computer, whichever machine they are of; `processor` is in tenths of a
percent of one core and null until two readings saw the process.

A failure is `denied`; `unavailable`; `machine-unreachable`; `unsupported`; `gone`, when the process
or service had ended already; `not-stoppable`, for what no terminal of the Session runs or what is
Orchbee's own; `refused` by the machine's system; `ends-terminal`; or `no-port-free`. `ended` with
`ending: true` means that it was told to end and has not left yet. Rust and TypeScript enforce the
byte bounds of a program and a command and the bound of 4,096 processes over all terminals in
addition to JSON Schema; the request keeps the 16 KiB intent cap, and a result is bounded to 8 MiB.
The [shared corpus](v1/workbench-processes-conformance-v1.json) holds the cases for every binding.
The [Server](../../apps/orchbee-server/docs/ports-and-processes.md) owns what counts as a service and
what a stop ends.

## Project and Workspace icon choices

[`workbench-navigation-icons.schema.json`](v1/workbench-navigation-icons.schema.json) owns
`workbench.navigation-icons` and its `.result`, OBWP kinds 97/98, which a Session serves where its
handshake answer lists the `client-server` capability `navigation-icons`. The request's `action` is
`current`, which reads every choice and is the only action a State stream follows, or `choose`,
which keeps `choice` for one Project or Workspace and removes the choice where `choice` is `null` or
empty. The answer is `current` with the whole document, `chosen` with the revision that holds the
choice, or `failed`.

A choice is the Client's own model: an optional `color` as `#rrggbb` in lowercase and an optional
`picture`, which is `letters` with optional text, a `symbol` name, a `shape` code or an `image`
address. A request carries each part as an unchecked string, so that the Server answers a choice it
does not keep by name, as `invalid-choice` or `image-too-large`, instead of a contract failure;
every published choice is checked. An image is only a `data:image/png;base64,` or
`data:image/webp;base64,` address with padded base64 of at most 128 KiB decoded, and all images of
one document hold at most 2 MiB decoded, past which a further image is refused as `full`. Letters
hold 1 to 64 bytes without control characters, a symbol name at most 48 bytes of lowercase words
joined by hyphens, and a shape code at most 32 lowercase letters and digits. The Server checks only
the form of a symbol name and of a shape code: which symbols exist and what a code draws belong to
the Client, so a Client leaves out a symbol it has no drawing for.

The document lists Projects and Workspaces in ascending identity order, each at most once and never
with an empty choice. Its `revision` counts the choices' own changes from 1 within one Server
process, apart from the Workbench revision, which a choice never moves; a Client keeps the later of
two documents of one connection. A request holds at most 512 KiB, so that an image several times
its bound is still refused by name, and an answer at most 4 MiB. The
[shared corpus](v1/workbench-navigation-icons-conformance-v1.json) checks closed shapes, each bound
and the two image types against the schema and both bindings; an invalid case's `boundary` says
whether the schema refuses it or the bindings alone. The
[Server](../../apps/orchbee-server/docs/workbench-checkpoint.md#record-of-icon-choices) owns the
choices and their record.

## Session usage reads

[`workbench-usage.schema.json`](v1/workbench-usage.schema.json) owns `workbench.usage` and its
`.result`, OBWP kinds 99/100: what the Agents on a machine used, as the machine's `orchbee-files`
reads it from the records those Agents keep there. A Client sends it only to a Server whose
`client-server` answer lists `workbench-usage`. Its one `action`, `ask`, puts one `question` to one
`machine`, so a slow machine holds up only its own answer. It opens no stream and changes nothing.

`report` asks for the table of all use, its times by the clock that `offsets` describes: each says
from which instant, in Unix seconds, local time is how many minutes east of UTC, and the first also
holds for all time before it. A Client that names the `version` it has as `known` is answered
`unchanged` while the report is still that one. `titles` asks for the titles of up to 128
conversations of one Agent, answered in the order asked, null for one without a title: the report
names a conversation only by the Agent's own id. Nothing a person or an Agent wrote is in either
answer but those titles.

`limits` asks only what the providers still allow each account. The answer comes from what the
Agents were told and wrote down or handed over, asks nobody and reads next to nothing, so a Client
may ask after every turn, with the `version` it has as `known`. A window that started again since
is left out, because nobody said how much of it is used. `asks` names the Agents whose own command
can tell more on that machine, and the question `ask` has it run once, for the account that an answer
gave as `agent`, `name` and `id`. The provider hears of it, so only a person's own press sends it. It
may take longer than a minute, and is answered `asked` with all that is known then, or `refused`,
where `until` is when a press may run it again.

A report's `rows` hold one array for each column, all of the same length and in the order of
`minute`, which counts local minutes from 1970-01-01. A row is what one conversation used of one
model in five minutes, or in a whole hour before `fineFrom`, by itself or, with `subagent` 1, by its
sub-agents, and names its `conversation` and its `model` by their place in those lists. A model's
`price` says how its rows are charged: `listed` rates in US dollars for a million tokens, `recorded`
where the Agent wrote down the cost itself, or `unknown`; a row's own `cost`, in millionths of a
dollar, is added in every case.

`accounts` are those the Agents on the machine were signed in to. An `id` is the same on every
machine and stands for the account itself; without one, all that is known is the folder of the
Agent's own files, the `name`, which on another machine may belong to somebody else. A conversation
names its `account` by the place in that list, or none where several could be the one, and is listed
once for each account it was continued with.

`progress` says how much of the records is read while some are not, `unread` how many could not be
read, and `missing` which Agents had deleted records before anybody counted them, and from when on
all are there. `limits` are what each account's provider still allows, as its Agent was last told.
How much of a window is `used` is absent where nothing says so. `reached` lists when it was used up,
now and in earlier rounds, and when it started again, so that a Client, which knows what the account
used on every machine, can work out the share of a round of which nothing was told.

`answered` and `failed` both list the `machines` a Client can ask now, this computer first, then
every machine that runs a terminal of the Session, so a page that asks this computer learns whom
else to ask. A failure is `denied`; `unavailable`, when no usable answer came in time;
`machine-unreachable`; or `unsupported`, where the machine has no `orchbee-files` of the Server's
build. Rust and TypeScript enforce in addition to JSON Schema that the columns are of one length,
that every index names an entry, that an answer fits its question, and the byte bounds of its texts.
A request is bounded to 128 KiB, for the longest ids of 128 conversations, and a result to 64 KiB
over the 6 MiB of an answer. The [shared corpus](v1/workbench-usage-conformance-v1.json) holds the
cases for every binding.

## Workspace idle reads

[`workbench-workspace-idle.schema.json`](v1/workbench-workspace-idle.schema.json) owns
`workbench.workspace-idle` and its `.result`, OBWP kinds 81/82: whether a conditional Close of one
Workspace would ask first, without closing anything. The request names the Session and the
Workspace. An outcome is `idle`, `busy` with the `members` that keep the Workspace from closing
unasked, or `failed` with `denied`, `not-found` or `unavailable`. A member names its Tab, Panel and
Presentation and a `reason`, `running` or `unknown`; members are distinct Presentations, at least
one and at most one per Panel node a Context admits. A Client sends the read only to a Server whose
`client-server` answer lists the
[`workspace-idle` capability](../connection/README.md#generation-registry). The
[shared corpus](v1/workbench-workspace-idle-conformance-v1.json) checks closed shapes, the
vocabulary, the member bounds and distinct Presentations in Rust, TypeScript and JSON Schema; the
request keeps the 16 KiB intent cap and the result its exact bound for the most members. The
[Server](../../apps/orchbee-server/docs/terminal-tab-close.md#workspace-idle-check) owns the evidence.

## Machine release

[`workbench-machine-release.schema.json`](v1/workbench-machine-release.schema.json) owns
`workbench.machine-release` and its `.result`, OBWP kinds 83/84, both under the 16 KiB intent cap.
A Client sends it before it removes a saved machine from the Session's catalog, only to a Server
whose `client-server` answer lists the
[`machine-release` capability](../connection/README.md#generation-registry). The request names the
`machine`. An outcome is `released` with `terminals`, how many of the Session's terminals ran there,
and `ended`, whether none runs there any more; `unavailable` where the Server runs no remote nodes
and changed nothing; or `denied`. The [shared corpus](v1/workbench-machine-release-conformance-v1.json)
covers Rust, TypeScript and structural schema validation. The
[Server](../../apps/orchbee-server/README.md#remote-node-loss) owns the release.

## Worktree removal facts

[`workbench-worktree-removal-facts.schema.json`](v1/workbench-worktree-removal-facts.schema.json)
owns `workbench.worktree-removal-facts` and its `.result`, OBWP kinds 85/86: what removing one
linked checkout would discard, without changing or fetching anything. The request names the Session
and the Workspace whose checkout it is, the `checkout` beside it where the Workspace's folder holds
several, or the `checkout` alone where no Workspace has it. An outcome is `observed`, with the
Workbench revision, the
checkout's `uncommitted` files (`counted` changed and untracked, `many`, or `unknown`) and, unless
the checkout is detached, its `branch`: name, tip, nullable `target`, `merged`, nullable
`uniqueCommits` and `deletable`; or `failed` with `denied`, `unavailable`, `not-found`,
`source-changed` or `timeout`. A Client sends the read, and a Remove intent's `deleteBranch`, only
to a Server whose `client-server` answer lists the
[`worktree-branch-removal` capability](../connection/README.md#generation-registry);
[`workbench-worktree.schema.json`](v1/workbench-worktree.schema.json) owns `deleteBranch` and the
`removed` status's `branch` outcome. The
[shared corpus](v1/workbench-worktree-removal-facts-conformance-v1.json) and the
[branch removal corpus](v1/workbench-worktree-branch-removal-conformance-v1.json) cover Rust,
TypeScript and structural schema validation; the request keeps the 16 KiB intent cap and the result
an 8 KiB bound. The [Server](../../apps/orchbee-server/README.md#retained-worktree-continuation)
owns the read and the deletion.

## Web page registry, operations and page host

[`workbench-pages.schema.json`](v1/workbench-pages.schema.json) owns three requests and their
results, which a Client sends only to a Server whose `client-server` answer lists
`workbench-web-pages`.

`workbench.pages`, OBWP kinds 87/88, reads the Session's live pages. The request names only the
Session and opens a State stream. An outcome is `current` with a `registry` or `failed` with
`agent-pages-disabled` for a request through the Session API while the setting that lets Agents use
web pages is off, `denied` or `unavailable`. A registry carries a nonzero `revision`; `desktop`, `running`,
`not-running`, or `elsewhere` while Desktop runs in another Session; and `pages` in content identity
order, each once, at most 1,024 and at most 64 of them Peek pages. A page carries its `contentId`;
`confirmsLeaving`, whether it asks before it is left; `debugConnection`, whether a program holds its
debug connection; the `operator` that operates it now, `{"kind":"terminal","presentationId":…,"name":…}`
for an Agent in a terminal, with the `machine` that runs the terminal when it is a remote one, or
`{"kind":"external"}`; `peek`, for a page a window shows as its Peek,
with that window's `clientId`, the page's `machine`, `profile`, `title`, `url` and `opener`; and its
`state`: `placed`, `waiting-for-desktop`, `loading` or `ready` with its load's `loadId`, or `failed`
with a `reason`, `unreachable`, `machine-disconnected`, `certificate`, `crashed` or `unresponsive`,
and the `loadId` of the load that failed when one started; or `closed` when the page closed itself,
until a person or an operation loads it again. A `loadId` is nonzero decimal text that every load, reload and new instance of the
page replaces; element references bind to it. An operator's name holds 1–128 bytes of UTF-8 without
control characters, line breaks or surrounding whitespace. The result is bounded to 4 MiB.

`workbench.page-operation`, OBWP kinds 89/90, runs one `operation` on the page `contentId` within
`timeoutMs`, 1 to 600,000, for an optional `caller`, the Presentation of the terminal an Agent runs
in. It runs once and opens no stream; the Server answers within `timeoutMs` and one second more,
while the page waits its turn and the page host runs it. `read` of the `snapshot`, `text` or
`console`, `screenshot` and `wait` only look at the page; `send`, `navigate`, `cdp-start` and
`cdp-close` act on it. `send` carries an `input`: `click`, `fill`, `type`, `key`, `hover`, `select` or `scroll`, naming an
`element`, which `type`, `key` and `scroll` may omit, by the number of its `@eN` reference. Text an input sends or a wait looks for has no
control characters but tab and line breaks and at most 8 KiB of UTF-8, which also bounds a
`select`'s 1–64 values together; a `key` is 1–64 printable ASCII characters, such as `Control+a`.
`navigate` goes `to` a `url`, a `file` of the page's machine by its `fileUrl`, `back`, `forward` or
`reload`; a Client sends a `file` only to a Server that lists `workbench-local-pages`, which answers
`unavailable` while the page host does not. `wait` waits `until` `load`, a `text` or
a `url` pattern. An outcome is `snapshot` or `text` with the `loadId` and at most 1 MiB of text;
`console` with the `loadId` and at most 500 `error` or `warning` entries of at most 2 KiB;
`screenshot` with the `loadId`, the `mediaType` `image/png`, a `width` and `height` of 1 to 16,384
and `dataBase64`, 1 byte to 16 MiB in canonical base64; `done` for an operation that acts; `debug-connection` with a `ws://127.0.0.1:` `endpoint`
on the computer that runs the caller's terminal, else on the Server's, and the `token` it asks for;
or `failed` with a reason: `content-unavailable`, `element-stale` when
the reference no longer holds, because the page loaded again, the element left the page or another
operator read it, `auth-required`, `page-unsaved`, `page-failed`,
`element-not-actionable` when the timeout passed while the element was there but could not be acted
on, with the `cause` it last had, `hidden`, `disabled` or `covered`, which no other
reason carries; `input-invalid` when the input cannot apply to the page: an unknown key, a target
that is no select or lacks the option, several values for a select of one, or a step back or forward
with no history; `dialog-open` when a dialog the page opened waits for the person, and the page
runs nothing until it closes; `desktop-not-running`, `desktop-elsewhere`, `timed-out`,
`outcome-unknown` when the
page host ended before it answered an operation that acts, which may have run,
`agent-pages-disabled`, `denied` or `unavailable`. A result may carry `raised`, what the page raised
while the operation ran, in order and at most 16 of them: a `dialog` with its kind in `dialog`,
`alert`, `confirm` or `prompt`, its `message` of at most 2 KiB of UTF-8, and the `answer` the page
host gave it, `accepted` for an alert and `dismissed` for a confirm or a prompt; or a `file-chooser`
the operation's input opened, which the page host cancelled, as Agents upload no files. The request
takes the 32 KiB bound of a page request; the result is bounded to the base64 of 16 MiB and 64 KiB
more.

`workbench.page-host`, OBWP kinds 91/92, is the channel of the Session's page host, the Desktop
that runs its pages. `attach` makes the sender the page host and names the Desktop's main process
in `desktopProcessId`, whose life tells the Server whether that Desktop still runs once it leaves.
It answers `attached` with its `inbox`: a nonzero `revision`; at most 64 `operations`, each with its
`operationId`, `contentId`, `operator`, `timeoutMs`, what remained of the request's timeout when the
Server handed it over and which bounds every wait the page host runs for it, and `operation`; at
most 64 `unloads`, each with its `unloadId` and `contentId`; at most 64 `reloads`, each with its
`reloadId` and `contentId`, a page whose unload ran for a close or a move that did not happen, which
the page host loads again; at most 64 `profileClears`, the named profiles being deleted; and
`agentPages`; every identity once. The page host clears the logins of each profile in
`profileClears` on every machine, then sends `browser-profile.delete-complete`, and a page host that
attaches meanwhile clears them too; while `agentPages`, whether the setting `agents.web_pages` lets
Agents use web pages, is false, it closes every debug connection and opens none. An operation that
leaves the inbox unanswered is withdrawn, and the page host stops it. It opens a State stream and is
answered only there; the sender hosts the Session's pages until it detaches or that stream or its
connection closes, and the Peek pages it registered end then. `report` sets a page's
`state`, `confirmsLeaving` and `debugConnection`; `answer` gives an operation's `outcome` and what
the page `raised` meanwhile; `unloaded` answers an unload: whether the page unloaded, or it asks
before it is left; `reloaded` answers a reload; `register-peek` registers a window's Peek page,
answered `peek-registered` with its `contentId` and the profile it took; `update-peek` sets the
`url`, the `title` or both that a Peek page shows now; `end-peek` ends one; `detach` leaves, for the
`reason` `session-switched` or `quitting`. The others answer `accepted`. `failed` carries `denied`,
`unavailable`, `busy` while another Desktop hosts the Session's pages, `not-attached` for a sender
that does not host them, or an attach stream asking again after it left, `content-unavailable` for
a page the Session does not hold, or `entry-unavailable` when the operation, unload or reload no
longer waits.
The request is bounded to the operation result's bound and 1 KiB more, the result to 2 MiB.

The [shared corpus](v1/workbench-pages-conformance-v1.json) checks closed shapes, the vocabulary,
the byte budgets and the frame kinds in Rust, TypeScript and JSON Schema, and the
[local page operation corpus](v1/workbench-local-page-operations-conformance-v1.json) the `navigate`
to a file.

## Agent integration jobs

[`workbench-agent-integration.schema.json`](v1/workbench-agent-integration.schema.json) owns
`workbench.agent-integration` and its `.result`, OBWP kinds 63/64. `start` embeds one
[Agent integration request](../agent-integration/README.md) and `completed` one report; every other
action and outcome names the Worker generation and job it is fenced to. The
[shared corpus](v1/workbench-agent-integration-conformance-v1.json) checks closed shapes and
vocabularies, node path forms, job identities, and a report above the default result limit; the
bindings also enforce the 10 KiB request and 36 KiB result limits and the operation contract's
byte rules. The [Workbench binding](../../crates/workbench-protocol/README.md#agent-integration-jobs)
owns correlation.

## Configured command wire contract

[Configured commands](v1/workbench-configured-command.schema.json) close the native installed-command catalog, invoke and private independent-popup lifecycle. Native CLI `orchbee.command` embeds the same nested receipts; its Client popup follow-up uses the version-1 control contract. IDs identify the normalized installed configuration and do not authorize caller-provided executable text. A catalog entry's nullable `display` is display text only: the command line or plugin target the TUI's key help shows, with control characters, separators and reordering format scalars removed, at most 512 UTF-8 bytes; it never names what an invocation runs. Required nullable source and selection fields distinguish global shell/plugin actions from current presentation-bound invocation; selected plugin text is captured from the exact terminal revision. Rust and TypeScript check ID/source/context correlation, row span, shared byte bounds and nested receipt identity in addition to JSON shape checks. [The native model](../../apps/orchbee/docs/custom-commands.md) owns execution, uncertain effects, process retention and cleanup.

Nested Panel rejections retain the complete canonical command rejection vocabulary, including
`confirmation-required`; both this schema and the embedded CLI receipt keep that same closed enum.
The shared corpus admits that receipt and rejects unknown reasons or extra rejection fields. This
does not add conditional commands to configured input or widen unrelated CLI failure contracts.

Canonical split `ratio` is optional with an equal default and finite 0.1–0.9 bounds. `layout.set-split-ratio` carries exact ordered identities, revision and previous/new ratios; its result is `split-ratio-configured`. See [shared ratio ownership](../../apps/orchbee-server/docs/shared-split-ratios.md) for cohort and durable compatibility.

## Native Settings wire contract

[Settings](v1/workbench-settings.schema.json) defines the closed `read` and `edit` requests and their `current`, `edited` and `refused` outcomes. An edit carries 1 to 64 changes with unique dotted keys; each change has `key` and exactly one of `value` (a boolean, an integer, a string, or for a structured key an array of entries) and `restore: true`. A snapshot carries a decimal-string `revision` shared with the configuration snapshot, a nullable display `filePath`, the file `status` (`ok`, `missing`, `syntax-error` with `reason`, `line` and `column`, or `unreadable` with `reason`), the `platform`, every scalar key in `values` (null for an unset default), the keys the file holds in `set`, the effective `launchProfiles` and bounded `diagnostics`. To a Client whose handshake answer lists the [`worktree-repositories` capability](../connection/README.md#generation-registry) it adds `worktreeRepositories`, the admitted `worktrees.repositories` entries with the absolute `directory` each `root` names, setup commands included; that Client may edit the key, whose entries then admit `path`. The [`worktreeRepositories` corpus](v1/workbench-settings-worktree-repositories-conformance-v1.json) pins the member, and any other Client reads a snapshot without it. A refusal carries `reason` and exactly the members that reason admits: `key` for `unknown-key`; `key` and `detail` for `invalid-value`; `detail` (`invalid-toml` or `invalid-utf8`), `line` and `column` for `syntax-error`; `detail` for `unusable-file`; none otherwise. Requests and results are each bounded at 2 MiB. The schema is self-contained and checks structure only; the [settings registry](../../crates/local-runtime/README.md#published-key-file) decides which keys exist. The shared corpus runs in Rust, TypeScript and JSON Schema. The [native Settings owner](../../apps/orchbee/docs/native-settings.md) governs the TUI page.

The launch catalog, in a snapshot's `launchProfiles` and in an edit of `terminal.profiles.<platform>`,
preserves literal argument order, unique profile ids and membership of the selected default. Only
`system-default` may have a null name. Names are trimmed and at most 512 UTF-8 bytes; executable paths
and each argument are at most 32 KiB, with at most 128 arguments and 64 profiles, and the catalog is
at most 1 MiB. These byte and relational checks supplement JSON Schema. The settings reader also
requires a custom executable to be absolute in its platform's form and refuses a Windows system shell
as a login shell.

## Cross-Client parity sources

Four version-1 files hold parity data that native and GUI tests share. Three hold data that native
tests previously read from GUI package sources, and the fourth holds a display rule both Clients
implement. Each carries `contractVersion: 1`; TypeScript and Rust tests read the same file, and
neither reads the other's source.

- The [action identity registry](v1/workbench-action-identities-v1.json) lists, per owning GUI
  catalog (`workbench`, `tabs`), every GUI-namespace action identity that a native Client reuses.
  Each `workbench` entry must be a `WORKBENCH_ACTION_IDS` value in `apps/web`'s Workbench, and each
  `tabs` entry a `TAB_STRIP_ACTION_IDS` value in `@orchbee/tab-strip`. The native action projection
  reuses exactly the registered set; native-only identities keep their own namespace and are not
  registered.
- The [Tab Close target corpus](v1/tab-close-targets-conformance-v1.json) gives Tab order, pin and
  group membership, selection and target, with the expected selected, other, trailing and group
  Close sets. `getTabCloseTargets` in `@orchbee/tab-strip` and the native Close-set owner must
  produce the same sets. It compares target policy only; lifecycle sequencing and empty-group
  cleanup stay with each host owner.
- The [shared theme colors](v1/shared-theme-colors-v1.json) are the one authority for the colors
  the GUI's Light and Dark themes share with the native Orchbee Light and Dark: the ordinary action's fill
  with its hover and press, and the Agent state colors, whose traffic light each polarity keeps
  for every theme of that polarity. Each color is an exact `#rrggbb` sRGB value; `opacity` marks a translucent
  color that lies over the surface beneath it. The `@orchbee/design-tokens` registry must resolve
  the matching system color to that value, and the native theme's matching role must carry it,
  composited over its chrome when translucent; a name either consumer cannot map fails its test.
  Every other color, terminal-native colors and reduced-color fallbacks stay with each theme's
  owner.
- The [Agent start rows corpus](v1/agent-start-rows-conformance-v1.json) gives an
  [Agent catalog](#session-agent-catalog-reads), a query and whether the not-found fold is open,
  with the expected status row (`looking`, `couldnt-check` or none) and the ordered rows the Start
  Agent list shows: `heading` rows naming a group (`recent`, `installed`, `not-checked`,
  `not-found`), `provider` rows with their group and right-hand `detail` (`command`, `not-found`,
  `cant-check`), and a closing `fold` row with its count and `holds`, which names the row: `not-found`
  when every folded row is `not-found`, `cant-check` when none is, `both` otherwise. The `not-found`
  heading, and only it, carries `holds` too, named the same way by the provider rows listed under it,
  so the opened fold or a query titles that group as the fold row would. The rule is the
  one display rule for both Clients: Recent (the first three `recent` providers that are `found`),
  Installed (every other `found` row, by the Clients' shared popularity list, then A–Z by product
  name) and the fold holding every row neither `found` nor `checking`, in that order, as `not-found`
  or `cant-check`. While any row is `checking` there is
  no fold row, but a
  query or an opened fold still lists the rows already known as the Not found group; a `checking`
  row is never listed. This holds from the first lookup on and keeps the last rows while a later
  lookup runs or fails (`running` or `failed` with `checkedAt` set). After a `failed` or
  `unsupported` lookup with `checkedAt` null, Recent (the first three `recent` providers not
  `not-found`), Not checked (every other row not `not-found`, in that order) and Not found. A provider in
  Recent is never repeated in another group. A query, trimmed and ignoring case, keeps the rows
  whose product name, command or id contains it, searches the folded rows as the open Not found
  group, and a group without a row shows no heading. A case's `menu`, where it has one, is how every
  menu that starts an Agent splits the Recent and Installed rows: `listed`, the Agents the menu lists
  itself, and `more`, those in its More Agents submenu. Up to six are all listed; of more, the first
  five of those rows are. Both keep the order of popularity, so that starting an Agent moves no row.
  Case catalogs hold only the
  rows a case needs, in catalog order, so they meet the catalog schema but not the bindings'
  one-row-per-provider rule. Both protocol packages check that the corpus is well formed; the
  native and GUI row models must produce its rows.

Reusing another identity, changing Close target policy, changing a shared color or changing the
Agent start display rule updates the file and every consumer in one change.
`scripts/verification-scope.mjs` records the exact consumers of the first three files; a change to
the Agent start rows corpus runs the full gate.
