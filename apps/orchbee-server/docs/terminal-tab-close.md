# Canonical terminal Tab Close

Status: accepted consequential local Close contract with strict schema and Rust/TypeScript bindings.
Server/Worker execution, retained maintenance, exact session cleanup and canonical publication are
integrated, with deterministic carrier and Linux protocol-client process evidence. Native Close
control and membership installation are integrated; Server-side PanelSplit and aggregate Close now
have authority tests, a bounded model and a Linux real-terminal witness; the
[Workbench Client runtime contract](../../orchbee/docs/workbench-client-runtime.md) records the Linux TUI
Close-to-Empty, manual Create and retained-shell reentry witness. These bounded checks do not
establish release readiness or production restart recovery. This Server-owned reference
governs the lifetime workflow, cross-owner settlement and refinement obligations for Server, Worker,
protocol and native Client maintainers. Update it with those implementations and their evidence.
[Workbench authority](workbench-authority.md) continues to govern the current
canonical projection and Workspace membership.

## User outcome and lifetime authority

Worktree Remove can hold canonical Workspace Close publication while the existing continuation disposes every captured terminal and finishes local cleanup. The Worktree owner installs the exact operation/Close association under the same gate as Close admission. Both scheduled and direct publication refuse the hold; only exact publication-ready evidence permits Git removal. A known Git failure retains the Workspace structure and its Close fences. After a failed Worktree, an explicitly confirmed ordinary Workspace Close may release the hold without Git; a competing Close during a pending Worktree is busy. A new Worktree Remove of that Workspace instead takes the hold over from the failed one, which can then no longer be resumed, and carries on from the same Close. Reads, failed Close admission and a conditional or composition-only join never release it. A hold can outlast the attempt budget by any amount, so it pauses the held publication's budget: maintenance leaves a publication-ready held Close unparked, and that budget restarts at the first step after the last release. Successful Git deletion retains a monotonic completion marker before releasing publication, so a later Worktree Resume only finishes canonical Close. This boundary preserves layout for restoration; it does not restart shells. The [CLI Worktree model](../../orchbee/docs/windows-worktrees.md) owns the user-visible partial outcome and recovery.

### Unbound and mixed scopes

Close resolves the exact Context/Tab/Panel from the canonical tree before collecting bound members.
A Panel is a whole-Tab scope only when it is the Tab's sole layout leaf. Bound-member counts never
widen the scope across unbound siblings, and an unbound primary never substitutes a bound child.
The retained command owns the scope address even when no physical terminal exists. Such a Close
needs no Worker or runtime owner: it reserves normal ledger/revision credit and follows the same
queued publication, replay/join, status, publication-failure and Resume path. It never emits Dispose.

An open Close [holds back](#overlapping-closes) the same operations whatever its bound-member count, unbound Panels included. Publication re-proves exact bound membership and canonical scope and removes only that scope. Missing scope keeps its typed refusal. Mixed members, child-only bindings, publication-only Close, replay, scope fences and unrelated binding preservation remain required evidence.

### Overlapping Closes

An open Close holds back what would change what it removes, and nothing else, because its
publication re-proves that exactly the terminals it ended stand there. Until it has published, these
answer `terminal-busy`:

| Open Close         | Held back                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One child terminal | Starting that child and changing its machine                                                                                                                        |
| A Panel            | A new child terminal in it, starting any of its terminals, changing the machine of any of them, and moving the Panel to another Tab or its content to another place |
| A Tab              | The same in each of its Panels, and every split, Panel move, Panel and content that would change its layout                                                         |
| A Workspace        | Every change of what its Areas of Tabs hold or where they stand, and of the Workspace's machine                                                                     |

Everything else goes ahead. A Panel with a closing child takes a new child, closes another one beside
it, splits and moves. A closing Tab, or one with a closing Panel, moves within its Area of Tabs, to
another Area and along with a merged one, while the other Tabs of the Area are pinned, grouped,
reordered and created. What a Close removes keeps its identity through each of these, so publication
finds it where it stands then.

Closes nest from the inside out. A Close is accepted over the open ones inside what it removes: a
Panel's over its children's, a Tab's over those and its Panels', a Workspace's over all of them. It
captures only the terminals none of them ends, publishes after they have, and shows as its status
the one furthest from done among its own and theirs, while its reads list the terminals it captured.
Renewing it, by an ordinary Close or a Resume, renews the stopped ones inside with it; a conditional
Close over a stopped one answers `confirmation-required`; and one inside whose outcome is unknown, or
that nothing may continue, keeps the wider Close `terminal-busy`. A Tab that the Closes inside its own
have already taken leaves its Close nothing to remove, which then closes at the current revision. The
other way around, a Close of something that an open wider Close removes is `terminal-busy`, because
its terminals end already.

### Workspace lifetime extension

The local Server accepts Close only for Workspace-owned Contexts. Lifecycle grants, exact binding/runtime identity, retained Read/Resume, continuation budgets and cleanup-before-removal apply equally to grouped and ungrouped Workspaces. Directory availability neither grants nor blocks Close; exact live runtime identity still gates a new primary.

`WorkbenchTerminalMembership` enumerates canonical primary/child bindings with explicit primary role; unbound members remain in the tree. Groups and pinned/grouped Tabs retain their separate structural contracts. No context-kind flag or bootstrap slot exists.

Publication re-extracts current target membership after cleanup and removes only its captured scope. Sibling Create/Rename/Move and other Contexts survive. Pending creation settles through its original token without rewriting historical revision. The last Tab leaves its Workspace and Directory reference intact; explicit later Tab creation rechecks directory admission and allocates fresh identities.

Close primary capacity and revision credits are Session-wide: every non-Closed primary reserves one
future revision in the shared ledger, and publication consumes exactly that credit with one
revision increment. Admission, aliases and exact replay do not advance revision or duplicate
cleanup. Closed tombstones and immutable acknowledgments survive later context changes. Failed
or unknown disposal cannot publish removal; known disposal with blocked cleanup remains retained,
renewed by the Server within its [automatic allowance](#automatic-renewal) and then by explicit
Resume or a fresh confirmed Close of its target. This extension adds no persistence, remote execution,
cross-context transfer or recovery of unestablished runtime identity.

`Ctrl+B x` closes the selected canonical Workspace Tab after localized confirmation of what it
ends for **all attached Clients**: running terminal execution, retained output of ended terminals,
or both, as the [Client close impact](../../orchbee/docs/native-tab-close-sets.md#close-impact)
counts them. Cancel changes nothing. An independent
trusted-local lifecycle grant authorizes this effect; navigation permission or Input controller
ownership alone does not. A read-only Viewer may Close if its Client has the lifecycle grant.
The target is an exact retained binding, never an ordinal. Creating/Starting targets are definite
pre-effect `terminal-busy` until settled identity is available. An unestablished live Worker
generation or exact Host identity permits neither killing nor canonical removal.

Closed means known Host disposal, exact Worker/Server cleanup and canonical removal. No automatic replacement occurs. Last-Tab removal leaves a usable empty Workspace with no selected member, viewer or controller; Refresh and explicit `c` remain available. Startup observes this empty membership and does not recreate a terminal. Remote adoption, changed-epoch recovery and persistence retain their separate contracts.

The local transport integration grants `manage_terminal_lifecycle` independently of read,
navigation, Create, Viewer and controller authority; only trusted-local composition explicitly
sets it. Close and Resume require that grant; status Read requires read authority. Authorized
requests reach the retained Session/Workbench Close authority. Read/Resume check the retained Session
identity before operation lookup: wrong Session is Denied. A matching Read reports the retained
operation or NotClosing; unavailable authority remains unavailable. This identity check survives
publication retirement and does not materialize a snapshot. Maintenance availability gates new
primary acceptance and fresh Resume after retained replay/alias/receipt decisions; it does not
erase old acknowledgments or status. Existing Create/Move adapters
reject Close-only reasons, accepted outcomes and response envelopes as action-incompatible.

### Workspace scope Close

`workspace.close {workspaceId}` admits a scope Close over the Terminal Context of
every Area of Tabs of the named Workspace, floating ones included, under the same
lifecycle grant, fingerprint, replay/join precedence and revision-credit rules as a
member Close. Admission resolves the current `(workspace, terminalContext)` pair,
the context being the Workspace's first Area of Tabs, independently of Project
membership, freezes the ordered leaf membership of every Area less what
[Closes inside it](#overlapping-closes) end already, its first one first and the
floating ones last — a scope with zero members, as of an Empty Workspace, is
valid — and reserves one credit plus the bounded retained record. An
admitted-but-uncommitted structural write or a creation still settling in any of
those contexts refuses `terminal-busy`; the retained record then fences later member
closes and structural writes on each of them until publication or a terminal status. A same-scope fresh command joins the operation with its own fixed
ledger acknowledgment, renewing it once when it is ordinary and the operation is parked
resumable, as [a member Close join](#close-command-and-retained-status) does; an identical
retained fingerprint replays it.

Acceptance returns `workspace-close-accepted {closeRequestId,
workspaceId, terminalContextId, acceptedRevision}`: the primary command request ID
is `closeRequestId`, and `acceptedRevision` is the admitted base, exactly as for a
member Close. The effect-free `workbench.workspace-close.read {protocolVersion,
requestId, sessionId, workspaceId}` allocates no ledger entry and returns
`not-closing`, `denied`, `unavailable {reason:server-busy}`, or
`available {closeRequestId, workspaceId, terminalContextId,
attemptGeneration, status, counts, members}`: `members` preserves the frozen
admission order with per-member lifecycle truth only — the close revision belongs
solely to the scope `status` — and `counts` aggregates the same rows. Scope lookup
includes the closed tombstone, so a scope already removed by publication still
answers `available` while the [ledger](workbench-authority.md#commit-and-replay)
retains it. `workbench.workspace-close.resume {protocolVersion,
requestId, sessionId, workspaceId, closeRequestId,
expectedAttemptGeneration}` applies the identical generation discipline and
reserved control storage, echoing the scope fields in every result.

Once every captured member is known-disposed and exact cleanup is done,
publication re-proves the membership of every Area of Tabs of the Workspace and
removes the Workspace, its layout and every one of those Terminal Contexts together
in one canonical commit and records the Closed tombstone. Project metadata, the global Directory pool,
other Workspaces' directory associations and the Git checkout are preserved, and no member
row carries the close revision.

### Workspace layout replacement

`workspace.replace-layout {workspaceId, layout, leaveConfirmed?}` is a Workspace scope Close whose
publication installs a template's Areas instead of removing the Workspace. It needs the lifecycle
grant and a navigation grant. It admits, captures, fences, answers `workspace-close-accepted`, reads
through `workbench.workspace-close.read` and `workbench.close-operation.read`, and resumes as
`workspace.close` does, under its own fingerprint, and it runs the leave check of every page of
the Workspace's Areas as `workspace.close` does. It never joins an open Workspace Close and no
command joins it: either finds the other `terminal-busy`. After the busy and `content-unsaved`
refusals, admission builds the template over the current snapshot and refuses it before any effect,
retained as any rejection is: `url-invalid` as `tab.create-layout` refuses a page, and
`resource-limit` for pages past the registry's 1,024, the Workspace's own counted as gone, or for a
candidate past an identity, context or projection bound.

Once every captured member is known-disposed and exact cleanup is done, publication re-proves the
membership of every Area of Tabs of the Workspace, then in one canonical commit removes those Areas
with their Terminal Contexts and adds the template's, each Tab built as
[`tab.create-layout`](workbench-authority.md#unbound-layout-creation) builds one with every
Presentation unbound. The Workspace keeps its identity, Project, primary Directory, machine and
File Bar identity, and its `terminalContextId` follows the template's first docked Area of Tabs. A
template the snapshot no longer admits by then parks the operation awaiting publication with
`preparation-failed`, resumable.
The Closed record no longer names the Workspace: `workbench.workspace-close.read` answers
`not-closing`, `workbench.close-operation.read` still reads it by `closeRequestId`, and a later
`workspace.close` admits a new scope.

## Conditional idle admission

`workspace.close-if-idle {workspaceId}` is a distinct command fingerprint with the ordinary
lifecycle grant, replay/conflict, capacity, Session/revision and complete Context membership checks.
It shares the pending-create/split guards and the rules of
[overlapping Closes](#overlapping-closes). The Session resolves **every bound Presentation** no open
Close ends yet, including children under an unbound primary, while holding the coordinator gate.
An empty bound scope, or exact `Uncreated` or [`Gone`](#gone-terminal) evidence
or the Server's own `QuietRuntime` evidence for **every** member, permits conditional admission. `Uncreated` still requires a settled failed/unavailable Create
before Host commit with `Unavailable(None)` runtime identity; missing or ambiguous records never
establish it. A retained Started result or a Client's attached panes is not live process evidence.

For runtimes, the service drops registry/Session locks and then gathers the same evidence, and
decides by the same rule, as a conditional [Tab or Panel Close](#tab-and-panel): each member's
read-only lifecycle inspection, then one on-demand read of every live member through the
process observer. Every target pins Worker generation, binding fence and full Host
creation/epoch/terminal identity. Because a Workspace reads every Tab's terminals in turn, one
four-second budget covers its whole scope; slow outstanding transport keeps its existing carrier
response bound and cannot renew this budget. Each target requires an exact lifecycle observation.
On a Host that serves inventory pages, the walk reads to the end of one generation and needs
exactly one match. An absent, failed or incomplete inspection leaves its member unproven, which
asks. Final admission repeats ordinary guards and exact runtime matching under the Session gate.
A same-base `confirmation-required` retains no Close credit, fence, publication or runtime effect;
revision/structural conflicts retain their ordinary precise outcomes.

Accepted conditional Close installs the existing complete reservation/fence before releasing the
gate and from then on is the ordinary Close of its scope, as an accepted Tab or Panel Close is: it
terminates live members, because the Server's own evidence already decided, escalates to Force
after grace, and disposes ended ones. A Host refusal is retried within the attempt, and a park
after it reports `HostRefused`, including partial member results. A fresh explicitly confirmed
ordinary `workspace.close` renews a resumable record of its scope, conditional or ordinary, as
[a joining Close](#close-command-and-retained-status) does, retaining its canonical Close ID and all
receipts; a conditional record then carries that confirmation. A fresh `workspace.close-if-idle`
over such a record is answered `confirmation-required`. Outstanding or unknown signals cannot be
renewed. Exact request replay never grants another attempt, and changing the same request ID's
action still conflicts.

`project.dissolve-if-idle {projectId}` requires navigation authority and freezes all addressed
Project member Contexts under that same gate. Its borrowed admission first applies ordinary
grant, replay/capacity, Session/revision, Project and organization-conflict checks, rejects committed
but unsettled terminal creation in **any** member Context at the current revision, and prepares
the bounded organization plan before accepting exact per-binding evidence. It retains the stricter
never-created proof; every runtime still requires confirmation. Acceptance removes only Project metadata
and ungroups its Workspaces, preserving every member ID, directory, Context and runtime. It never
composes Close operations. Explicit `project.dissolve` remains compatible.

Uncommitted Tab/Panel Create admission and preparation retain an exclusive mutable Authority
borrow; the service retains registry → Session gates through their commit or drop. They cannot
interleave a conditional command before membership and its retained pending entry commit together.
Create commits advance canonical revision, while later runtime settlement does not. A caller using
that new revision must still be refused while the exact Context has a pending terminal settlement.
Dropping admission or preparation preserves the old snapshot and installs no pending reservation.

`ConfirmationRequired` is definite no-effect, not authorization to resend. A Client may offer a
new complete, source-checked confirmation; only a later explicit confirmation sends the ordinary
action with a new request ID. Revision drift, unavailable authority and uncertain transport remain
distinct and cannot become idle or automatic retry. The finite authority transitions and
[conditional admission tests](../src/workbench_authority/terminal_tab_close/tests/context/idle.rs)
cover committed-but-unsettled creation at the current revision, dropped uncommitted preparation,
post-acceptance creation fences, whole-Project and
child-only scope, retained refusal/replay, grant denial and confirmed-action compatibility. Session
tests additionally own the mapping from real terminal records to this evidence, and the
[Workspace owner test](../src/local_terminal_service/tab_close/tests/workspace_close/idle.rs) reads
every Tab of a two-Tab Workspace: a Host `idle` guess alone asks, a quiet scope terminates without
the guard, an ended member needs no read, and a missing member asks. Parser and authority tests
alone do not establish current Host process state or real TUI behavior.

This is an admission-predicate refinement of the existing retained Close machine, not a second
lifecycle owner: accepted conditional Close enters the same reservation and publication transitions.
The new wire discriminants refine complete request fingerprints, and definite refusal has no effect
before a separately reviewed unconditional request. Registered replay and Close models retain their
own abstract scope. Their execution does not by itself prove fresh process/prompt classification or the concrete never-created predicate,
the complete primary/child/Project-member extractor, concrete pending entries and precommit gate exclusion,
cross-language decoding, or fresh Client draw and request-ID escalation. The implementation and Session
witnesses above carry those obligations separately; native process and prompt behavior additionally require the Host regressions and real TUI witnesses.

### Workspace idle check

`workbench.workspace-idle {workspaceId}`, behind the `workspace-idle` capability, answers whether a
conditional Workspace Close would ask, so a Client can decide before an action that ends the
Workspace's terminals some other way, such as moving the Workspace to another machine:

- The answer is `idle` exactly when a conditional Workspace Close admitted at that moment would
  accept, and `busy` otherwise, because a move or a close must not end a program unasked where the
  other would ask. Members come from the same Presentation membership, without the terminals an open
  Close ends already and with one the Server gave up on as unknown, each with the same
  `Uncreated`, `MachineStopped`, `QuietRuntime` or runtime evidence, the same read-only lifecycle
  inspection and the same
  process-observer read, within one four-second budget.
- `busy` names every member that keeps the Workspace from closing unasked, with `running` when its
  shell reported a running command or a program holds its console and `unknown` when the evidence
  could not be read or did not tell. Unlike a Close, which stops at the first member that asks,
  the check reads every member, so a confirmation can name them all.
- The check is a read. It admits, reserves, fences and retains nothing, and it never enters the
  Close ledger, because a refused conditional Close retains its rejection and a read must not.
  Nothing it answered binds a later Close, which reads its own evidence again; a program started
  between the two is the same window an asked confirmation has.
- A request whose Session is not this one is `denied`, an unknown Workspace is `not-found`, and a
  Session without a Workbench is `unavailable`. A Client whose Server lacks the capability, or that
  gets no answer in time, treats every terminal as unknown, never idle.

The [Session test](../src/local_terminal_service/tab_close/tests/workspace_close/idle_read.rs)
reads a two-Tab Workspace under the evidence the Workspace owner test uses: a running shell is
named with the quiet one still read, a silent shell and a missing member are unknown, an ended
member needs no read, and the snapshot is unchanged.

### Tab and Panel

`tab.close-if-idle {terminalContextId, tabId}` and `panel.close-if-idle {terminalContextId,
tabId, panelId, presentationId?}` are distinct fingerprints answered by the ordinary `tab-close-accepted` or
`panel-close-accepted` receipt or a retained `confirmation-required`. They take the ordinary
lifecycle grant, replay/conflict, capacity, Session/revision and scope checks, and resolve scope
like the ordinary actions: a Tab's last layout leaf closes its Tab. A request for a Tab or Panel
whose Close is already open joins it whichever form opened it; any other
[overlapping Close](#overlapping-closes) follows the ordinary rules.
A conditional request for a Close the Server has given up on, parked resumable, is answered
`confirmation-required` instead, so only the person's confirmed ordinary Close renews it.

The Server, not a Client, decides whether such a Close asks first. While `terminal.confirm_close` is
off it runs a conditional Tab, Panel or content Close as the ordinary one and an `if-idle`
[Tab set](#tab-set-close) Start as a confirmed one, without reading a terminal; a conditional
Workspace Close still asks, and unsaved contents still refuse. Otherwise, under the registry → Session
gates the service captures the exact member runtimes and reserves nothing; a runtime it cannot
resolve asks. It drops both gates, then one one-second budget covers each runtime's read-only
lifecycle inspection and the read of every live runtime through the process observer. One
on-demand job carries every live target and reads each on a temporary observation viewer, a fresh
frame first and then one process sample, and stops at the first terminal that asks. Final admission
re-enters the gates, repeats every ordinary guard and counts each proof only for the exact runtime
it was read from: Worker generation, binding fence and full Host identity. A changed runtime asks;
revision drift keeps its ordinary `revision-mismatch`.

A member closes unasked when its lifecycle observation reports Exited or Failed, or its own read
shows nothing beyond an idle shell. Two facts decide. The shell's report comes from the frame: the
reader's correlated markers, else the OSC 133 prompt marks on a complete frame's rows; a full-screen
view or a delta frame reports nothing. The process sample proves a shell only when its root is an
interactive shell of its platform's family by the rule `orchbee-agent-observation-protocol` shares
with Agent start (`cmd`, PowerShell and `pwsh` on Windows; `sh`, `bash`, `zsh` and `fish`
everywhere, so also Git Bash) and no other member holds the console except a console host, the
`gitstatusd` of Powerlevel10k's prompts and further interactive POSIX shells, as the bash below Git
Bash's launcher or the forks a theme keeps: what those run is a member of its own. For a Windows
shell the Host's own record of the launch counts before that rule, since a shell from before an
update carries an earlier managed startup. A command reported running or a program holding the
console asks. A shell at its prompt closes even when its sample is refused, unavailable or late; a
silent shell is judged by its sample alone. A fact the budget leaves unread counts as silence or as
unknown, so at expiry an unread terminal closes only on its shell's prompt report. A busy or stopped
sampler, a refused observation attach, an uncertain viewer cleanup, or a missing or failed lifecycle
read asks. A program the sample cannot see and the shell does not report still closes unasked, such
as a cmdlet under the system ConHost whose output scrolled its own prompt off the screen. An Orchbee
`cmd` marks its prompt but never its commands, so `pause` or `set /p` leaves the cursor below the
marked prompt and asks.

An accepted conditional Close is the ordinary Close of its scope from then on: it installs the
ordinary reservation and fences, terminates live members because the Server's own evidence already
decided, and disposes ended ones. `confirmation-required` is
definite no effect; a Client then asks and sends the ordinary `tab.close` or `panel.close` under a
new request ID. The [owner tests](../src/local_terminal_service/tab_close/tests/leaf_idle.rs) and
[evidence rules](../src/local_terminal_service/tab_close/evidence.rs) cover the decision table,
ended members, the budget, replay and the exact-runtime recheck; the native
`cli_windows_idle_close` witness reads a real PowerShell under the system ConHost and the bundled
ConPTY.

## Close command and retained status

The existing `workbench.command` envelope and full fingerprint
`(requestId, sessionId, expectedRevision, action)` admit
`{kind:"tab.close", terminalContextId, tabId}`,
`{kind:"panel.close", terminalContextId, tabId, panelId, presentationId?}`,
`{kind:"content.close", terminalContextId, tabId, panelId, contentId}` and
`{kind:"workspace.close", workspaceId}`. Precedence is lifecycle grant; exact
replay/conflict; retirement for a new mutation; ledger entry capacity; Session/base/context/strict
membership; exact target and terminal association; Busy/unavailable runtime identity; resource
reservations; joint acceptance. Accepted Close replay remains readable after Workbench retirement.
Replays have no effects.

A Panel close resolves one exact leaf Panel inside the named Tab and every terminal member of its
content; publication removes the Panel with its content, a file content included.
When that leaf is the Tab's only leaf, the command admits as an ordinary Tab close over the whole
membership; otherwise it admits as a leaf-scoped close over exactly those members. An unknown
`panelId` on a surviving Tab returns
`PanelUnavailable`; a missing Tab returns `TabUnavailable`. Every scoped close still freezes its
captured leaf membership at admission and disposes and cleans each captured leaf through the same
continuation. A close of what an open Close already removes joins it with a fixed acknowledgment of
its own, whichever action asked: a Panel close that has become the close of its Tab joins that Panel's
earlier one. Any other overlap follows [overlapping Closes](#overlapping-closes). A completed Close
retains only its tombstone: it intersects a later close only while a captured member still remains
projected — the existing invariant violation that retires the authority — so a completed leaf record
never blocks a whole-Tab close of its surviving Tab by address alone. Disjoint leaf closes on one
Tab may therefore retain separate primaries.

A Panel close that names `presentationId` closes one child terminal. The ID must name a child
Presentation of the leaf Panel; the primary Presentation or an unknown ID returns
`PanelUnavailable`. The command admits a child-scoped Close over exactly that child's bound member,
even when the Panel is the Tab's only leaf, and its outcome is the ordinary `panel-close-accepted`.
Publication re-proves that one member and removes only that child Presentation, wherever it stands
then; the Panel, its primary Presentation, its sibling children and the Tab stay, and none of them
waits for it. A Client whose active child disappears shows the primary again. `panel.close-if-idle` takes the same optional `presentationId` and reads only that child.
Shell exit close never names one.

A content close names the leaf Panel's one content by `contentId`, a file content's own identity
or a terminal content's primary Presentation identity; a content the Panel does not hold returns
`ContentUnavailable`, before any fence. Closing the content closes its Panel. A file content
closes at once: one commit removes the Panel, collapsing its parent split, then an emptied Tab,
answered `content-closed` and retained like any settled command, unless an open Close or a terminal
still settling covers its Panel, which is `terminal-busy`. A terminal content closes through this
lifecycle with its child terminals, answered `content-close-accepted`: the Close admits as that
Panel's close would, Tab-scoped for the Tab's only leaf. `content.close-if-idle` reads that
content's members as a conditional Panel Close reads its own; a file content has none to read and
closes at once. `close-operation.read` names a content Close by its Panel's Tab, as it
names a leaf Close.

Acceptance spends no canonical revision. Its fixed outcome is
`tab-close-accepted {closeRequestId, terminalContextId, tabId, acceptedRevision}` or
`panel-close-accepted {closeRequestId, terminalContextId, tabId, panelId, acceptedRevision}`,
echoing the admitted action's fields. The primary
command request ID is `closeRequestId`; `acceptedRevision` is the revision that primary command ran
at, not removal: its expected revision, or the later one current once the
[pages it closes passed their leave checks](workbench-authority.md#page-registry). Every alias
acknowledgment preserves this canonical operation's original
`closeRequestId` and `acceptedRevision`, even when the alias has a newer expectedRevision; its own
full request fingerprint remains retained. Clients validate the target/canonical operation, and
that a primary acknowledgment is no earlier than their expected revision; an alias acknowledgment
may be earlier or later. A conditional Close's `confirmation-required` follows the primary's rule,
and a page content's `content-closed` is later than the expected revision. Every canonical receipt must
have `acceptedRevision < u64::MAX`: primary acceptance reserves a removal revision under
`r + c + 1 <= M`. An alias admitted at `u64::MAX` may still acknowledge an older accepted revision.
A fresh current-base Close of the same visible closing target joins the primary operation with
its own fixed ledger acknowledgment and never reserves a second lifetime owner or revision credit.
When that operation is parked resumable, a fresh ordinary Close renews it once after its alias
commits, as an accepted Resume does (generation, deadline and restored
[automatic allowance](#automatic-renewal)), only while the maintenance owner is available; a
progressing, unknown or nonresumable operation, or an unavailable owner, leaves the join
effect-free. A fresh conditional Close over a parked resumable operation is answered
`confirmation-required`, and exact replay never renews. A fresh Close of an already removed target returns `TabUnavailable`; retained
replay/status still describe the old operation. Existing typed Denied/Rejected/Unavailable apply;
the precise added pre-effect Unavailable reasons are `terminal-busy` and `terminal-runtime-unavailable`.

`workbench.tab-close.read {protocolVersion, requestId, sessionId, terminalContextId, tabId}` is
effect-free and uses Session read authorization, including after publication retirement. It allocates
no command-ledger entry. `workbench.tab-close.result` echoes the read identity and returns
`not-closing`, `denied`, `unavailable {reason:server-busy}`, or
`available {closeRequestId, terminalContextId, tabId, attemptGeneration, status}`. Only a close of
the whole Tab answers: a Tab close, or a Panel close admitted as the close of the Tab's last leaf.
A leaf-scoped Panel close shares the Tab address without closing the Tab, so this read never
answers with one; it is read by its operation through
[`workbench.close-operation.read`](../../../crates/workbench-protocol/README.md#retained-close-identity-lookup),
which reads a Tab close by its `closeRequestId` as well. Lookup includes closed tombstones; once the
[ledger](workbench-authority.md#commit-and-replay) let one go, this read answers `not-closing` and
the read by operation `not-found`. A Tab retains at most one close of its own, because a later close
joins an open one and a closed Tab never returns under its monotonic ID, while leaf closes of its
Panels may retain any number of records beside it. Should several Tab closes be retained, the open
one answers, else the one admitted at the newest revision. Read authority does not authorize Resume.

| Status                                             | Retained meaning and permitted continuation                                                                                                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `closing {phase}`                                  | `queued`, `waiting-grace`, `waiting-outcome`, or `disposing`; Server owns continuation, including step retries and automatic renewals. Signal acknowledgment is not lifetime completion. |
| `cleanup-blocked {reason,resumable}`               | Known state parked after the Server gave up; only explicit Resume can restart an eligible attempt for the same identity and phase.                                                       |
| `outcome-unknown {phase,reason}`                   | Terminate, Force or Dispose may have crossed the Host boundary. Preserve membership and known facts; no blind resend, deletion or replacement identity.                                  |
| `disposed-awaiting-publication {reason,resumable}` | Dispose is known; only remaining exact local cleanup/publication may run, never termination again.                                                                                       |
| `closed {revision}`                                | Exact disposal, target-owner cleanup and canonical removal committed; immutable thereafter.                                                                                              |

Closed reason sets are:

- CleanupBlocked: `worker-unavailable`, `host-refused`, `cleanup-incomplete`, `inventory-incomplete`,
  `identity-conflict`, `continuation-budget-exhausted`, `resume-generation-exhausted`.
- OutcomeUnknown: `transport-lost`, `deadline`, `invalid-response`; phase identifies the affected
  step, exactly `terminate`, `force`, or `dispose`; a query failure alone is not a new unknown effect.
- Pending publication: `target-cleanup-pending`, `preparing`, `preparation-failed`, `authority-retired`.

Do not serialize arbitrary errors. A correlated Host typed failure maps conservatively to
host-refused/cleanup-incomplete, not a claimed no-effect rejection. The interactive Clients show
the target again after a blocked or unknown result, with one sentence that carries no reason, and
offer no Resume: closing that target again is an ordinary Close with a fresh confirmation. The
Resume request stays for the CLI and for scripts. Lost acceptance is recovered by status or
original command replay; reads and command replays never resume work, and only a fresh ordinary
alias of a parked resumable operation renews it.

The read result has exactly `kind`, `protocolVersion`, `requestId`, and `outcome`; only Available
contains the target fields above. A Read or Resume Session mismatch is Denied before target lookup.
This does not change the Close command's existing SessionMismatch precedence.

## Resume with reserved control storage

Primary admission reserves one bounded control cell and one last-accepted Resume receipt, including
maximum encoded response storage. Recovery requires no ordinary ledger entry or alias allocation.
The Close-specific control is
`workbench.tab-close.resume {protocolVersion,requestId,sessionId,terminalContextId,tabId,closeRequestId,expectedAttemptGeneration}`;
the Workspace-scope control `workbench.workspace-close.resume
{protocolVersion,requestId,sessionId,workspaceId,closeRequestId,expectedAttemptGeneration}`
follows the identical rules and echoes its scope fields.
It uses existing request-ID types, the lifecycle grant and renewed all-Clients confirmation.
`workbench.tab-close.resume.result` echoes request ID and canonical target and returns
`resumed {attemptGeneration}`, `stale {attemptGeneration}`, `denied`,
`unavailable {reason:server-busy}`, or `rejected {reason}`. Rejected reasons are
`operation-unavailable`, `operation-mismatch`, `request-identity-conflict`, `generation-mismatch`,
`not-resumable`, and `generation-exhausted`.

Every Resume result has exactly `kind`, `protocolVersion`, `requestId`, `sessionId`,
`terminalContextId`, `tabId`, `closeRequestId`, and `outcome`. Target fields echo the submitted
request even for Denied: on failure they neither disclose nor confirm an existing operation.
Resumed and Stale refer to a validated operation. There is no expected-generation echo.
The [wire contract](../../../schemas/workbench/README.md#accepted-tab-close-wire-contract) owns
closed schemas, framing kinds and cross-language conformance; these parsers do not authorize effects.

`attemptGeneration` and `expectedAttemptGeneration` share one Close attempt-generation domain,
distinct from Workbench revision: nonzero u64 values,
encoded as canonical decimal strings in `1..=u64::MAX`. Initial generation is 1. Under the owner
gate, check the grant and exact operation/target, then apply these rules:

1. The retained accepted fingerprint replays its original Resumed acknowledgment without changing
   state or clocks; the same retained request ID with different fields is request-identity-conflict.
2. Otherwise, an older expected generation is Stale with the current generation; a future one is
   generation-mismatch. Equality requires a known resumable parked phase, no dispatched step awaiting
   settlement and the exact target dependencies. A nonresumable phase is not-resumable.
3. Checked increment, checked deadline preparation, running state and receipt replacement form one
   prepared commit. Resource/clock preparation failure is Unavailable with control state unchanged.
   No ordinary ledger entry, revision credit or new nonce identity is allocated.
4. Increment never wraps. Exhaustion retains known facts and refuses Resume with generation-exhausted;
   a blocked operation exposes nonresumable resume-generation-exhausted. A disposed operation retains
   its disposed classification and the generation-exhausted refusal.

One generation plus the phase and last accepted receipt prevents delayed retries from resuming a
later attempt. There is no immutable replay promise for all refused controls or accepted receipts
older than the retained one: an older accepted request becomes effect-free Stale after replacement.
Native never automatically repeats a definite refusal. A lost reply may replay the same control;
Resumed acknowledges that attempt, while a status read establishes its current phase.

### Automatic renewal

Every Server call that can park a record (step selection, reservation, prequeue rejection,
settlement, local cleanup failure, publication preparation and publication failure) renews it in
the same owner step when it is now resumable and its in-memory allowance is above zero: the
checked generation increment, checked deadline preparation and running state of a Resume commit,
with no receipt, ledger entry, revision credit or confirmation. A person-started Close holds two
renewals: admission sets the allowance, and every accepted Resume and renewing join restores it. A record with an
unknown member, an outstanding step or only nonresumable parks is never renewed, and generation
exhaustion parks it as above. The allowance belongs to the record, not to a member: a record with
several members renews when any member parks and none is outstanding, so one failing member can
spend both renewals while others still run, and the record gives up sooner than a single Tab would,
never later. The status stays `closing` across a renewal, so the first parked
status a reader sees comes after the allowance is spent. A Resume prepared against the generation a
renewal replaced is `stale`, whose status read shows the Server still continuing.

## Server continuation and exact Host lifecycle

Each visible Tab has at most one Close owner, with 256 Tabs per context. Session-wide primaries and
aliases share the [command ledger](workbench-authority.md#commit-and-replay). One maintenance owner
serves the current single `LocalTerminalService`/Session. Each turn settles the steps their Workers
answered, hands out at most one more, yields on backpressure and waits for no Worker: an answer wakes
the owner. A Worker holds one step at a time and a Close has one out at a time, so a machine that
answers late, up to its whole response budget, holds up only the Closes that end a terminal there.
Round-robin selection is not an OS fairness guarantee. Other Client threads may write Session state
and share the existing bounded Worker carrier. Client disconnect does not cancel the Server-owned
attempt.

Both production Session constructors start one named maintenance thread before Client admission;
spawn failure prevents startup. The service retains its handle and the thread holds only a weak
service reference between turns. Existing process-lifetime ownership adds no production Drop join
or shutdown budget. Acceptance commits before lifecycle IPC, and returning its acknowledgment
never waits for the maintenance reply; response delivery is not a dispatch gate. Owner availability
gates only new primary acceptance and fresh Resume, after exact replay/alias/receipt decisions.
Reads and retained acknowledgments remain available if that owner stops.

The wake flag is cleared before scanning retained canonical operations, and notifications set it
after owner gates are released. Waiting rechecks that flag and the earliest retained due time, so
a wake between scan and wait cannot disappear. Between turns the owner keeps its round-robin cursor,
a request ID, and the steps its Workers hold; all operation state remains in the primary authority
record. Backpressure uses the core's 250 ms
retry-not-before time without renewing its deadline. Pre-token identity/lease candidate failure
uses the same 250 ms wake cadence, with the core deadline checked before each retry.
A prepared exact step seal is retained before
it is submitted; successful enqueue is charged using `admitted_observed_at`, even after expiry,
and its answer is always settled, also before an owner that stops ends, outside transport-spanning
owner locks. KnownDisposed
Resume validates the retained old target and local dependencies without requiring a live Worker.

An attempt has **30 seconds**, **32 submitted Host steps**, and **at least 250 ms between query
submissions**, except the first four queries after the Host accepts Terminate, spaced 40, 40, 70
and 100 ms. A shell at its prompt exits within about 50 ms of Terminate, so its Tab is published
without waiting out a whole spacing; the fourth query rejoins the 250 ms grid, and the three extra
queries come out of the same step allowance. Sample Server-monotonic time at atomic primary acceptance or successful Resume;
checked-add the deadline before commit. Queueing, backpressure, grace and all pages consume that
same elapsed budget. Before the next step, require `now < deadline` and remaining step allowance;
count a step when admitted to the carrier. A Worktree hold is the one exception: it defers a
publication-ready Close without spending this budget, and its release restarts the deadline. Backpressure consumes time without a Host step, clock
reset or busy loop. Each lifecycle step contains at most one Host request; no hidden page/retry loop.

Each terminal of a Close numbers its own steps, by an attempt and an ordinal within it, because its
Worker admits a step only right after the last one it recorded: a later one of the same attempt, or
the first one of a later attempt. A renewal starts a new attempt for each terminal it continues whose
current attempt has a step the Worker may have recorded, and leaves the others at theirs, so stopping
at one terminal never puts another one's next step out of order. A step the Worker certainly never
recorded, one refused before the carrier queued it included, gives its number to the next. The
[attempt generation](#resume-with-reserved-control-storage) Clients read is the Close's own, which every
renewal advances.

A retryable step failure does not park. Prequeue unavailability, an admitted step that was not
delivered, Host unavailability before handoff, an expired lease or unavailable binding, a typed Host
failure, a rejected or invalid inventory page and a lost query reply each take the same stage again
as a new step no earlier than 250 ms later, inside the same deadline and step allowance. When that
budget is spent, the park reports the last such cause: `worker-unavailable`, `host-refused`,
`cleanup-incomplete` or `inventory-incomplete`. Identity conflicts, a mutating step's unknown
outcome, local cleanup failure and publication failure are not retried within the attempt.

Preserve the existing independent budgets: Worker HostExchange is **10s**; Server carrier frame I/O
is **2s**, with a separate **20s response wait**; submission waits on `result.recv()`. The 30s
attempt budget governs next-step admission, not Host join, scheduling or total return time.
Never discard an already-dispatched receipt at expiry or Resume over it: settle its exact known
acknowledgment or postdelivery Unknown first, then park if the budget is spent. Close does not
rewrite carrier timeouts.

The Worker lifecycle-step boundary carries product binding, Worker generation, full Host identity,
operation/step correlation and fresh authorization; a Viewer ID is not lifecycle authority. Reuse
Host Terminate, Force and Dispose. Host ACK carries terminal ID, while its envelope supplies epoch
and correlation; the prepared seal and full OBCN result retain creation/Worker-generation identity.
Validate these actual fields. Each observation uses the Host's exact terminal lookup where available.
It establishes either the target's current lifecycle or its absence in the bound Host epoch.

On older Hosts, an inventory walk begins without a cursor and stays in one Host epoch/inventory generation.
Validate bounded page size and contiguous advancing cursor/generation; retain bounded target-match
facts. Every page, stale-cursor response and restarted first page spends the same step/deadline/query
budget. A stale cursor discards the incomplete walk and may restart only within remaining allowance.
A rejected or invalid page is retried after the spacing; a walk the budget ends parks
inventory-incomplete. Only full same-generation
exhaustion establishes absence; a partial page never does. Identity mismatch is a fenced conflict.
Even proven absence of a previously known same-epoch target requires its exact idempotent Dispose
acknowledgment before cleanup/removal. Stable inventory membership does not prove lifecycle freshness;
Host revalidates each mutation. Do not adopt unknown identities or new epochs.

For a running target: exact Terminate acknowledgment → fixed **five-second grace** → Force if no
settled outcome → exact Exited/Failed outcome → Dispose. Grace and known signal facts survive
attempt expiry/Resume: no renewed grace or repeated acknowledged Force. AwaitingStart goes directly
to Dispose; Exited/Failed still obey Host outcome-publication and cleanup barriers. A typed blocked
Dispose is retried through its idempotent known-state path within the attempt and after renewal or
Resume. Ambiguous delivery of Terminate, Force or Dispose parks Unknown under existing fail-closed
carrier rules, with no blind resend or replacement; a query changes nothing, so its lost reply is
only a failed read.

## Admission fence and cleanup in every owner

Close acceptance fences new target Attach, **Control Acquire**, Input, Resize and Start. Acquire
creates a fresh Host input/resize attachment: Server checks the lifecycle gate before reservation
and again before installing a returned grant. A pre-Close Acquire acknowledged late cannot restore
the target lease. Already admitted traffic settles under existing causal/Worker ordering; there is
no fictional global drain or successful Detach. Other terminals stay usable. Target-scoped Close
errors remain distinct from existing protocol corruption that may retire the shared carrier.

Host Dispose alone does not clear Worker `HostViewers`/`HostControllers` or Server controller
reservations, each a bounded set of slots. Closed must release target slots without idle
Clients polling or dropping, and preserve unrelated entries.

1. Before Dispose, prepare bounded exact-target cleanup storage/seal. Worker validates the Host
   acknowledgment and retains KnownDispose before nonallocating removal of only the target's viewer,
   controller and queued frame/feedback entries in the exact Host epoch/Worker generation. Typed
   Disposed is returned only after this cleanup. Late events/old Detach/Release settle idempotently.
2. Server validates the full result identity/correlation, retains KnownDisposed, and removes only
   the matching `ControlTarget {worker,generation,hostEpoch,terminal}` plus exact controller ID.
   Retain target revocation so old `ControllerLease`/`ViewerAttachment` settlement is idempotent local
   cleanup; it cannot send stale Host operations, retain occupied slots or delete newer grants.
   Controller lease Drop first reads the current reservation under a short controller gate. If
   that readable reservation is absent or belongs to another controller ID, the old lease settles
   locally without a carrier request or map mutation. Exact-owner cleanup keeps its existing
   transport path outside the gate; an unreadable gate is not evidence of revocation. This check
   does not cancel cleanup already admitted before revocation.
3. Preserve registry → Session lock order; the controller gate covers only short exact mutations.
   Never hold owner locks across transport or lease Drop. A local cleanup failure retains
   DisposedAwaitingPublication(target-cleanup-pending); publication waits. After cleanup, a
   publication failure retries publication only.

Lost Host acknowledgment retains fenced affected facts as Unknown. Lost Worker delivery after
local cleanup retains its known effect through result/exit handoff; Server reports only what it
observed. No broad map clear, new-generation cleanup, entry recreation or successful-Detach fiction
is valid at these cuts.

The Server session refinement is implemented and covered by the carrier/process witnesses below.
Viewer/controller owners retain the product Worker/Terminal IDs, Worker generation and full Host
creation/epoch/terminal identity. The single Workbench Close primary, including its Closed
tombstone, supplies the new-effect fence, and exactly matching DisposedAwaitingPublication/Closed
supplies local attachment disposal proof, until the binding
[retired](../README.md#terminal-binding-retirement). From then on its absence supplies both, since a
binding leaves only once its terminal ended and no terminal ID is issued twice. A Viewer-issued
Start fence is historical, while maintenance cleanup validates the primary's entire accepted runtime
including its fence. Close admission resolves exactly one retained binding: Creating/Starting is
TerminalBusy; unknown, missing or duplicate association is TerminalRuntimeUnavailable. A definitive
uncreated binding follows the failed-launch removal contract below, and one unavailable with a
retained Host identity is [gone](#gone-terminal). A known identity also requires the current Worker
generation. A confirmed Close resolves a member no Worker can end
[unreachable](#unreachable-terminal). Historical Started never implies that Host is still Running.

Preserve existing session/request/sequence/current-Worker checks. Newly fenced Attach uses
TerminalUnavailable, Control uses ViewerUnavailable, and Start uses TerminalCreateUnavailable.
Start applies that fence after existing AlreadyStarted/GeometryConflict decisions and before new
fence/identity/dispatch preparation. Registry → Session → controllers protects Acquire reservation
and returned-grant installation; Attach also installs under Session after revalidation. Failure leaves
the candidate owned until all guards are released. Already-admitted Input/Resize retains its actual
result. Exactly disposed Viewer Detach settles local absence as Detached; Poll/feedback becomes
TerminalRuntimeUnavailable, with no Worker cleanup request. A Detach after a changed Worker
generation also answers Detached ([viewer relay](../README.md#local-client-viewer-relay-refinement)). Closing/Unknown alone permits no such
disposal-derived settlement.

For Server cleanup, the retained canonical request ID and full runtime are the pre-Dispose identity
seal. Under the same uninterrupted Session guard, validate KnownDisposed, capture and remove only the
current exact controller ID under one controller gate, release that gate, then mark authority
cleanup complete. An absent reservation is already clear. This local cut allocates no target/map
storage, performs no transport or lease Drop, and requires no live Worker. Failed proof or controller
access retains target-cleanup-pending. Old lease settlement preserves unrelated/newer IDs; it never
holds controllers while acquiring Session. Actual capacity release with idle Clients holding every
controller slot, and late Attach/Acquire process/carrier traces, must exercise the maintenance
consumer before delivery is claimed.

For a new Attach/AttachBinding, an existing exactly known-disposed Viewer may settle locally before
fresh attachment. Without that full old-target proof, preserve AlreadyAttached. First prepare the
fresh request through its existing syntax, authority, target, Worker and Close-fence checks; failure
leaves the old owner intact. Only successful inert preparation permits taking the old Viewer,
clearing its Detach intent and disarming its controller's Host Release from the monotonic disposal
proof. Drop those old values outside every owner gate, preserving exact controller-ID removal,
then dispatch the prepared fresh Attach with its normal late-install checks. No old Host cleanup
is sent; failed fresh attachment cannot restore the disposed Viewer. This reuses one of the
controller slots that idle Clients fill, without Poll, explicit Detach or Client Drop. Its process
witness is paired with an actual service/carrier observation, with every slot owned, of all other
reservations immediately after Closed, before any old-session action: implicit local settlement
alone cannot prove maintenance freed it.

The Linux Server process witness holds eight original admitted Client connections whose terminals
hold every controller slot of the Worker, closes one target, observes its exact canonical removal,
and creates/attaches/acquires a fresh target on the same connection without old Poll, Detach or
Client Drop. An unrelated original controller still executes a shell command. The separate actual
service/carrier witness observes every other original reservation immediately after Closed, before
any old-session action. Carrier tests also
hold Attach/Acquire and already-admitted Input/Resize across Close, and check that later fenced
effects spend no sequence or identity. Run `cargo test --locked -p orchbee-server` with the exact
Host/Worker prerequisites described by the Server test harness. These are Server protocol-client
and lifecycle-composition checks, not native TUI confirmation, Empty interaction, restart recovery
or installed-cohort verification.

## Revision credit and rebased publication

For current canonical revision `r`, accepted unremoved Close count `c`, and maximum revision `M`,
maintain checked **`r + c <= M`**. Primary Close requires `r + c + 1 <= M` and reserves one credit
without advancing revision. Every ordinary canonical write, including initial bootstrap/Create,
requires `r + 1 + c <= M`. Replay, no-op and Create terminal-result settlement spend no revision.
Final Close consumes its credit with `(r,c) -> (r+1,c-1)`; aliases/Resume spend no second credit.
Unknown retains its credit and addressable owner. Other writes may proceed and cannot spend it.

Before Host effects, reserve the primary command and maximum encoded command/ack/status/tombstone
charge plus Resume cell/receipt, including maximum revision representation and every bounded reason.
Prebuild fixed acknowledgment/classification storage. Aliases reserve their own fixed ledger entry;
all writers account for reserved entries/bytes. Reads spend none; finalization needs no later ledger
insertion. Serialized-byte reservation does not prove allocation, panic or crash atomicity.

The retained reservation is measured, never flat-rated: one checked sum of the
maximum legal wire cells — primary command plus acknowledgment, the worst legal
status document (a scope Close's document additionally charges one worst-spelling
member row per captured member plus separators), the worst Resume request and the
worst Resume result — plus the ledger entry's known cells (the `WorkbenchRequestId`
key head and its owned buffer, and the `RetainedRequest` inline enum cell holding
the record — each charged exactly once), the committed record's actual controlled
heap (the boxed record body, every owned identity buffer, both continuation/target
`Vec` capacities at element size, and one bounded lifecycle-request payload per
captured member), and two same-shape maximum receipt payload slots held for the
record's whole lifetime — a deliberate capacity cost covering the stored and
candidate receipt's coexistence, released only when the record leaves the ledger.
Only known-type payloads are charged: `Arc` refcount headers, `BTreeMap` node
structure, allocator metadata and RSS stay outside this controlled-payload budget
by contract; the key head and enum cell above are the charged known-type cells
inside the node. A leaf or aggregate member Close applies the same formula over
its own captured membership; an Empty scope Close charges the fixed share with
zero member payloads. Bounded vectors and the record are built and measured
before the ledger capacity check, so in the doubly-failed corner — ledger full
and a continuation-preparation checked deadline overflow together — the
preparation failure reports instead of the ledger verdict; the corner is
practically unreachable and carries no dedicated mechanism. Resume measures the
real candidate receipt before any state change: it must fit its reserved payload
slot, and the retained record — existing receipt included — plus the candidate
must stay inside the original reservation; over budget is busy, never malformed.
That total is wire-inclusive, so the comparison is looser than a heap-only bound
— exact in practice: every candidate fits its slot, every stored receipt fit the
same slot at its own admission, and no other heap cell can grow after commit.

Retain KnownDisposed and complete exact local cleanup first. Under the Session gate, validate current
applicable membership and the exact target tuple, then prepare from the **current** snapshot: an
aggregate Close removes every captured tree leaf as one Tab publication, preserving other Tabs,
order and labels. A leaf-scoped Close removes exactly its captured leaf: the leaf's parent Split is
replaced by the sibling subtree, retaining the sibling's own slot and Split identities, and the
surviving Tab keeps its ID, label and remaining members; when the closed leaf is already the Tab
root, the whole Tab is removed as for an aggregate Close. Releasing the gate requires
revalidation/repreparation. No old admission snapshot replaces later writes, no Session-wide
freeze spans grace, and the credit does not preassign the final revision.

Check actual encoded projection limits and delta/full-snapshot fallback; no future full buffer is
assumed preallocated. Preparation failure retains disposal, membership, credit and addressable status;
it is neither a pre-effect refusal nor permission to terminate again. Invariant-driven Workbench
retirement still permits cleanup status reads. Successful preparation commits membership, live Session
association, credit consumption and Closed together without further fallible work. Response loss
does not undo that commit.

## Exact Session completion

Close publication removes only the captured Workspace member scope after known disposal and exact runtime cleanup. It preserves every unrelated binding and metadata value, rebasing over current canonical membership. Last-Tab removal leaves an empty Workspace; last-Workspace removal leaves an empty Workbench. No Open slot, reference retargeting or change notification participates.

Pending sibling creation retains its original command/token, binding and result revision. Completion validates the exact retained runtime association, settles both original owners, and returns the command result. A removed member never authorizes a second launch; stale/foreign completion cannot overwrite a newer operation. Carrier/service witnesses cover both completion-before-publication and publication-before-completion orderings.

## Native removal and barrier composition

Same-revision snapshots remain exact. Higher revisions may remove IDs; surviving IDs preserve their
immutable tuple/binding/Presentation label while Tab label/order may change. A leaf close likewise
appears as a higher-revision contraction: the surviving Tab keeps its identity with exactly one
fewer leaf, the removed leaf's parent Split replaced by the sibling subtree. A native refresh admits
that contraction only as the exact sibling replacement of the frozen baseline tree; any other tree
shape change, removed-survivor mutation, or multi-leaf loss is divergence. When the contracted leaf
was the attached selection the native session retires; a surviving attached leaf keeps its
attachment and viewport. An available higher
canonical snapshot proves membership removal without per-missing-Tab status reads. For own known
Closed, its target must be absent at every snapshot revision at or above `Closed.revision`.

| Observation                                     | Required settlement                                                                                                                                                                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inactive removal                                | Drop its provenance only; preserve active Viewer/controller/generation.                                                                                                                                                                                    |
| Active/desired removal                          | Settle or definitively invalidate its old attachment before publishing another selection. Choose the survivor at the old ordinal, else the last survivor, else Empty. Fresh Attach failure is retryable selected-unavailable, never implicit Start/Create. |
| Closed with unavailable follow-up Snapshot      | Preserve the known Close through worker handoff and retain recoverable projection/publication state.                                                                                                                                                       |
| Last removal and manual Create                  | Empty has no Ready proof. `c` captures geometry with an Empty origin; precommit failure restores Empty, commit does not Detach an imaginary Viewer, and typed created projection/outcome governs selection/Attach.                                         |
| Empty Refresh sees another Client's Create      | Select first canonical member via fresh Attach/retry; no duplicate bootstrap/Create.                                                                                                                                                                       |
| Exact Create-revision Snapshot                  | Require original baseline plus appended new member; missing old/new member is divergence.                                                                                                                                                                  |
| Later CreateSnapshot                            | Old/new members may have closed. Preserve known Create; select new member if present, otherwise settle superseded-by-removal using its original appended ordinal and the neighbor/Empty rule. Old Ready anchor is historical cleanup data.                 |
| Switch target/outgoing removal                  | Keep attachment-generation cleanup order and cache frozen through its outstanding lease. Definite already-gone may settle cleanup; ambiguity cannot. Select a current survivor with a fresh key, never resurrect an ID.                                    |
| Move result/recovery removal                    | Exact Move commit revision requires its target; higher revision may remove it. Preserve Move commit and settle removal. Precommit TabUnavailable also requires authoritative reconciliation.                                                               |
| Refresh/other flight before removal publication | Closing/DisposedAwaitingPublication may still be a member with unavailable attachment. Retain identity/status until a valid snapshot confirms removal. Precommit restoration cannot undo observed removal.                                                 |

Existing Create/Switch forward **45s** and total **50s** captured deadlines remain unchanged when
removal crosses their active barriers. After completed Refresh/Move/own-Closed transport placement
or explicit recovery, a validated candidate needing new attachment reconciliation captures exactly
one fresh **50s total** setup budget at candidate installation: **45s forward**, with the final
**5s reserved for exact cleanup**. This covers old exact cleanup before fresh Attach, following the
existing Started recovery policy. Progress or Busy never renews it. Inactive-only removal changes
no attachment and needs no setup budget. Timely typed UI placement ends the transport deadline;
UI consumption has no synthetic deadline. Deterministic test clocks establish ordering, not OS timing.

Structural flights retain exact consumption/cleanup fences. Waiting for one Client's Close does
not freeze another Client's canonical writes. No inter-read freshness or unbounded barrier theorem
is claimed; repeated admission and late acknowledgments require composed implementation traces.

## Model and implementation dependency graph

The Close behavior above remains the contract. Its Server, Worker and native workflow models are retired; the following owner suites supply concrete implementation evidence. They do not exhaust all interleavings or prove eventual Host cleanup.

| Owner  | Implementation evidence                                                                                                                                                 | Required claims                                                                                                                                                                                        |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server | `src/workbench_authority/terminal_tab_close/tests`, `reservation/tests.rs`, `continuation/tests.rs`; `src/local_terminal_service/tab_close/tests`                       | Reserved revision/ledger credits, exact aliases and Resume generations, retained late receipts, current-state removal rebase, exact Create reference settlement, publication failure and target fences |
| Worker | `src/terminal_lifecycle_operation/tests.rs`, `src/host_connection/target_cleanup/tests.rs`, `src/terminal_authorization/lifecycle/tests.rs`                             | Exact request/target/epoch, ambiguous versus known effects, cache and reservation bounds, late Acquire and exact old lease cleanup                                                                     |
| Native | `src/workbench_state/tests/tab_close`, `src/workbench_client/mailbox/tests/tab_close.rs`, `crates/local-client/src/local_client/tests/workbench/tab_close/transport.rs` | Empty and surviving selection, attachment-generation fences, queued results, structural barriers, aliases, fixed deadlines and malformed/partial transport handoff                                     |

Paths are relative to each owner's application; the Server reservation and continuation paths are under the same `terminal_tab_close` owner. Run from the repository root:

```sh
cargo test --locked -p orchbee-server -p orchbee-worker -p orchbee --all-targets --all-features
```

Integration still requires composed traces: both A-close/B-create orders; Closing/Unknown survivor retargeting; Empty then fresh C; rejection of an old completion after C; pending/final replay after removal; cross-Client removal during barriers; and result/UI/retirement handoff. Grant checks, complete identities and fingerprints, exact encoded bounds, zero/noncanonical/max/overflow generations and closed failure reasons remain implementation obligations.

One submitted continuation step does not establish the whole inventory or Host lifecycle. Known-blocked and Unknown remain distinct; exact late Disposed receipts survive expiry. Unknown forbids disposal-derived cleanup or retry, but permits legitimate exact lease cleanup. Server cleanup is required before publication. Reads/replay remain effect-free. Initial admission captures membership at generation one; only eligible Resume or automatic renewal advances one generation without changing that membership.

Tests must cover full-ledger Resume, stale/duplicate/exhausted controls, revision reservation, inventory churn and complete last-page absence, idle Client slots and original creation-result preservation. Real process witnesses cover descendant cleanup while another terminal survives, last Close followed by explicit Workspace Tab creation, and bounded continuation accounting. Deterministic clocks prove ordering rather than OS timing. Unexecuted platform witnesses remain unverified.

Pure native transport validation may precede structural-flight integration; it grants no lifecycle effect, replay, reconnect or recovery authority. The unpublished local cohort activates and rolls back together. Rollback cannot revive terminated execution or discard retained cleanup facts. Server-restart persistence, permanent Host/platform recovery, changed-epoch adoption, remote operations, packaging and universal eventual cleanup remain excluded.

## Retaining a Workspace after failed Worktree removal

The Worktree owner may cancel canonical removal only for its exact held, quiescent
Workspace Close. All captured terminal targets must already have completed disposal
and local cleanup. Cancellation does not undo either effect: the retained Close
reports `disposed-awaiting-publication` with nonresumable `workspace-retained`,
keeps every old binding tombstone, and leaves the canonical Workspace in place.
It cannot publish removal or resume. It no longer fences Context structure or
participates in new Workspace/Tab/Panel Close lookup. A later ordinary Close
captures current membership and has its own identity.

Close membership includes all bound primary and child Presentations, including grouped/pinned
Tabs. Recovery retains the captured ordered membership and its exact identities.

While the hold is active, the claimed Worktree attempt may prepare a replacement
binding for one exact captured presentation. The original Context, Tab, Panel,
order, labels and split ratios remain unchanged. Each replacement mints a fresh
Presentation identity as well as a fresh terminal binding; a surviving Presentation
never changes its binding. Rebinding requires
the exact current old binding, a fresh binding on the same Worker, a quiescent
Close, and the retained operation/attempt. Preparation validates the entire new
projection before commit. A stale attempt, an already replaced slot, a duplicate
terminal binding, or an unrelated Close cannot mutate the projection. Session
composition commits this projection together with the new TerminalCoordinator
Create reservation before dispatching the default-shell launch.

The integrated recovery owner verifies the original checkout after a known Git
failure before launching any shell. It uses the verified checkout directory,
default shell, empty custom environment and initial 80×24 geometry; later Client
resize remains authoritative. It never replays the old Agent or program. Returned
Git failure, verification failure, each fresh launch result and partial recovery
are separate facts. Unknown deletion does not start recovery; an unknown launch
is retained and never automatically repeated. Cancelling the old Close does not
prove every replacement shell started. The Worktree receipt owns that distinction.

Core witnesses cover empty and populated quiescent scopes, pending cleanup,
stale/foreign ownership, duplicate bindings, repeated replacement/cancellation,
unchanged layout identities, old-binding fences, direct publication and Resume
refusal, and a fresh ordinary Close after cancellation. Session and Windows driver
witnesses additionally establish reserve-before-dispatch, generation fencing,
known-failure verification, partial launches, retry behavior, and Resume or explicit Close
finishing a hold that outlasted the attempt budget. These are bounded
tests; full platform acceptance remains a separate obligation. This workflow has no separate TLA model.

## Failed launch removal

A Tab, Panel or Workspace containing a definitively failed Create remains closable. Under the Session gate, TerminalCoordinator resolves every captured binding before Close admission. Exactly one binding in `Unavailable(None)` with a retained failed/unavailable Create outcome proves no Host terminal was committed; absence of an identity alone is insufficient. Host Create failures occur before its infallible terminal commit. Start and lifecycle failures do not establish this fact.

`WorkbenchTabCloseMemberRuntime` carries an exact runtime observation, the exact `Uncreated` product binding, or an [`Unreachable`](#unreachable-terminal) or [`Gone`](#gone-terminal) one. Every captured member stays in the ordered Close record and reservation accounting. An Uncreated member has no runtime identity and starts at publication; it issues neither lifecycle commands nor controller cleanup, because no successful identity could admit a Viewer/controller. `disposed-awaiting-publication` describes proven absence here and does not claim a Host Dispose acknowledgment. Mixed scopes still require every runtime member to resolve before any admission effect. The maintenance owner remains required, while an all-Uncreated scope needs no connected Worker.

Creating/Starting stays busy. Unknown, missing/duplicate bindings and contradictory accepted Create facts remain unavailable. Existing membership fencing, request replay, publication revision, failure parking and explicit resume rules apply unchanged. Publication revalidates the full ordered scope, including Uncreated members. Tests exercise actual failed-Create settlement, no-Worker removal, mixed scopes and unknown-outcome refusal.

## Unreachable terminal

A confirmed Tab, Panel or Workspace Close resolves a member `Unreachable`, its exact product binding,
instead of refusing `terminal-runtime-unavailable`, when that member's one binding awaits its start
or started, belongs to no popup, and names a remote node's Worker, one a committed Directory with a
machine names, while no Worker of that node serves. Like an Uncreated member it starts at
publication and issues no lifecycle command or controller cleanup, so its terminal keeps running on
the machine. Once the Close published, the retirement of released terminals records the member's
stop on its binding, which stays until a Worker of the node carries the stop out, as
[remote node loss](../README.md#remote-node-loss) states. A conditional Close still answers
`confirmation-required`: a terminal no Worker serves gives no idle evidence. Tests exercise the
publication with no Worker of the node and the stop the node's next Worker carries out before it
serves.

It resolves a member the same way when the outcome of its launch or start is unknown and another
Worker replaced its own, local or remote. An adoption takes over settled bindings only, so no Worker
can tell or end that terminal any more, and the binding retires without a stop to record. While the
Worker that was asked still serves, the member stays TerminalRuntimeUnavailable.

## Gone terminal

A Tab, Panel or Workspace Close resolves a member `Gone`, its exact product binding, when that
member's one binding is unavailable with a retained Host identity: an
[adoption](../README.md#managed-worker-replacement) found the terminal missing, as one whose program
had ended when its Host was lost, its remote node's Host is gone, also through a
[reclaim or a removal](../README.md#remote-node-loss), or its Host refused or failed its start.
Nothing runs it, so like an Uncreated member it starts at publication, issues no lifecycle command
or controller cleanup and needs no Worker, and the binding retires then. A conditional Close and the
[Workspace idle check](#workspace-idle-check) count it as proven idle, so closing it never asks. A
Close under way whose terminal an adoption finds missing goes on to its local cleanup and
publication in a fresh attempt budget. Tests exercise both, and a reclaimed node's terminal that is
never started there again and whose Tab closes unasked.

## Normal Shell exit

Server closes the Panel of an interactive Shell that exits with code 0, following Windows
Terminal's graceful close, and the Panel of any program whose creation set `closeOnExit` in its
launch options (`--close-on-exit` with `--exec`). Every viewer of the exact physical terminal, including Server sampling
viewers, passes the Host `TerminalExited` record through Server's exact identity check in the
viewer Poll route; only an `ExitCode(0)` record reaches the Session. Under the Worker and Session
gates, the Session admits an ordinary `panel.close` with a Server-generated request ID at the
current revision only when:

- no Close fences or has disposed the target;
- TerminalCoordinator retains the binding's Create as the same Started Host incarnation and Worker
  generation;
- the creation set `closeOnExit`, or the launch ran an interactive Shell under the Host launch
  rule: PowerShell with only plain
  interactive flags, `cmd` with only `/D` or `/Q`, or a POSIX shell with only interactive or login
  flags. TerminalCoordinator judges this when it plans the launch, from the argv it dispatches:
  the Client launch selection, else the custom default program from the launch's preference
  capture. It retains only the judgment, not the argv, and records it in the binding record's
  `interactive_shell` member, so a Server that adopts the terminal keeps the same answer. A default
  launch of the System shell always qualifies;
- the binding is the primary Presentation of a Panel's terminal without child Presentations.

The Session admits a `panel.close`, so a sole leaf closes its whole Tab, and the last Tab leaves its
Workspace empty, exactly as a user Panel Close would. The close maintenance owner then runs the ordinary continuation and
publication; native Clients remove the member through their existing peer-Close path. Nonzero,
signal and unknown exits, runtime failures, explicit or default commands and scripts and child
Presentations keep [terminal settlement](../../orchbee/docs/native-panel-lifecycle.md#terminal-settlement).
A refused admission changes nothing; the settled Panel remains until a later exit observation is
admitted or a user closes it. No command, wire field, setting or
receipt is added. Session coordinator tests cover eligibility, including custom default programs,
stale incarnations, single admission and leaf versus Tab scope; real-window review covers exit 0, nonzero exit, splits and the
last Tab.

## Workspace group admission

Ordinary Workspace Close rejects a known main-checkout Workspace with associated group members using `workspace-group-close-required`. It retains the same rejection/replay rules. The separate [Project close-all owner](../../orchbee/docs/windows-worktrees.md#project-close-all) freezes scopes and delegates each child to this lifecycle. Its internal admission token must match the retained operation, claimed attempt, exact canonical member and closed predecessor prefix; the wire action contains no bypass flag. Child Close remains the sole authority for terminal disposal, generation-fenced resume and canonical removal. Aggregate group reads carry compact child observations, while existing Workspace Close reads retain full terminal membership.

## Tab set close

`workbench.tab-set-close` (OBWP 67/68) closes several Tabs of one terminal context as one retained
Server operation: "Close other Tabs", a Tab group and a selected set. `start` names the context,
1–256 distinct Tabs in its current order, the expected revision and a condition, `if-idle` or
`confirmed`; `read` observes the operation by its ID. The [wire schema](../../../schemas/workbench/v1/workbench-tab-set-close.schema.json)
owns the bytes.

Admission runs under the registry → Session gates with the ordinary lifecycle grant. It requires
the current revision, the context and every named Tab in canonical order (`tab-order-mismatch`
otherwise). A member is `busy` while an open Close removes its Workspace, a terminal create or split
into it is unsettled, another pending set owns it, or its Workspace belongs to a pending group Close.
At most 64 sets are retained: the oldest settled set gives way, a pending one never does
(`capacity`). Admission freezes each member's display label and its ordered bound Presentations, less
those an open Close ends already, and records the Worker incarnation. A repeated Start
with equal context, members, condition and expected revision observes the existing set; any change
under the same operation ID is a `conflict`, and so is a Start repeated after its set gave way.

An `if-idle` Start decides like a conditional [Workspace Close](#conditional-idle-admission): the
gates capture every member's runtimes and reserve nothing, then one four-second budget covers every
member's lifecycle inspection and the read of every live member, outside the gates. Final admission repeats every guard and counts each proof only for the exact runtime it was
read from. When any member asks, the answer is `confirmation-required`: nothing is retained or
closed, and the operation ID stays free. A `confirmed` Start is admitted at once.

One owner thread, `orchbee-tab-set-close`, runs pending sets in admission order, each for at most
120 seconds, one member at a time. A member whose Tab is already gone is recorded `absent` and
counts as done. A member that stands in another Area of Tabs, or whose close would end a terminal the
set did not freeze, stops the set with `source-changed`, as does a replaced Worker; a missing Worker
stops it with `worker-unavailable`.
Otherwise the set submits the member's own `tab.close`, or for an `if-idle` set its own
`tab.close-if-idle` after a fresh one-second read of that member, under an internal token: the
claimed set, the exact member index, every earlier member done and the member unchanged. No wire
action carries a bypass. A child joins a Close of that Tab that is already open, and an ordinary
child renews one the Server has given up on, as any fresh ordinary Close does; an `if-idle` child
of such a Close asks. A child that asks stops the set with `child-busy`; any other refusal with
`child-admission`. The set reads the child
every 50 ms and publishes its request ID, attempt generation and status. A Closed child moves the
set on; an unknown outcome stops it with `outcome-unknown`, and a blocked child or one awaiting a
resumable publication with `child-blocked`.

A child's step retries and automatic renewals keep it `closing`, so the set keeps waiting within
its time limit; a blocked child is one the Server has given up on. Earlier members stay closed and
later ones are never submitted. The failed member's own Close stays retained and continues only
through its own Tab Close Resume or a fresh confirmed Close of its Tab; a set has no Resume. An ended set
releases the members it never submitted. After Start no Client cancels a set, and a Client that
exits ends only its own observation. Windows managed stop stops this owner after the group Close
owner and before Close maintenance freezes; every set it reaches fails `session-stopping`.
Publication only moves forward: a child keeps its identity, its generation never falls, `absent`
and a Closed child are final, and `closed` requires every member done.

The [authority tests](../src/workbench_authority/tab_set_close/tests.rs) cover admission guards,
replay and conflict, monotone publication and the child token; the
[owner tests](../src/local_terminal_service/tab_close/tests/tab_set.rs) cover the if-idle decision,
ordered children, an absent member, blocked and unknown children, the deadline, Session stop and a
Worker change.

## Complete Presentation membership

Panel, Tab and Workspace Close capture all bound Presentations that no
[Close inside them](#overlapping-closes) ends, in canonical Tab/tree order, with the primary before
each Panel's ordered children. Grouped/pinned Tabs remain eligible; their
metadata does not change terminal lifecycle authority. A Panel scope captures its primary and all
children together. It becomes a whole-Tab scope only when that Tab has no other distinct Panel,
regardless of how many Presentations the requested Panel contains.

Each captured binding has its own existing runtime resolution, reservation, disposal and cleanup
continuation. Publication remains forbidden until every target is settled. Unknown effects retain
existing quarantine/resume semantics and never permit removing an unprocessed child. Immediately
before publication, the owner compares the complete live scope to its captured identities and
bindings, in whatever order a move left them. A child addition, removal or replacement fails
composition and retains the known disposal facts without removing the canonical scope. Other Panels/Tabs and their metadata
survive unchanged. Whole-Tab publication removes only its source group if that removal empties
it; every unrelated group, including a peer-created empty group, survives. Panel-only removal does
not clean groups. This deliberately differs from GUI `TabModel.closeTabs`, which prunes all empty
groups: lifecycle publication cannot sweep unrelated data from the latest Snapshot. Publication removes all captured bindings together and preserves unrelated Workspace members.

The complete membership walker is shared with read-only registration; publication invokes it on
the prepared candidate. Unbound Presentations still refuse the complete capture, without filtering.
Other structural operations and native TUI navigation keep their separate admission contracts.
No new command, wire field, lifecycle receipt or permission is introduced. Focused evidence must
cover multi-Presentation Panel versus Tab scope, complete Tab/Workspace capture, partial target
settlement, unknown effects, tampered membership, surviving metadata and Workspace binding conservation. Full Windows CLI/TUI acceptance remains a later combined gate.

## Receipt identity reads

OBWP 61/62 reads the exact retained Close ledger entry by original request ID, including empty and completed scopes, under the existing Session read grant. It returns the original target and generation without resolving current layout membership. [CLI status and resume](../../orchbee/docs/native-operation-status.md) reuse existing generation-fenced resume admission; the read itself never renews an attempt or schedules cleanup.
