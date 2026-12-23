# Native panel lifecycle

## Bound and unbound members

Canonical Panels retain their primary and ordered children even when some members have no terminal
binding. Server runtime membership contains only bound members and records which one is primary;
a bound child never substitutes for an unbound primary. Registration and structural operations
preserve the unbound members. Legacy single-member readers keep their stricter contract.

Attachment uses exact existing Workspace membership and never launches implicitly. An unbound layout remains occupied. Explicit Tab Create, Split or member creation can establish a binding after the Workspace directory and Worker pass admission. A member a restore held, for an unavailable directory or because its terminal had ended before the restart, keeps that hold until [Retry, Start in home folder or Reopen](native-terminal-creation.md#tui-held-restores), Close, or an explicit member creation binds it; the new binding drops the hold.

Close determines its scope from canonical topology, never from the number of bound terminals.
Unbound siblings survive Panel Close. An entirely unbound Panel or Tab uses the retained Close
publication path without Worker disposal; it is removed only at canonical publication. Scope
conflicts, revision credit, replay, publication recovery and relocation fences still apply.

## Creating a Panel terminal

The private `panel.create-terminal` action addresses one canonical Context/Tab/Panel. Its closed
`target` is `child { label }` to append one bound child, or `unbound { presentationId }` to start that
exact existing primary/child while preserving its ID, label and override. Missing or bound targets
fail before launch, without primary fallback; child capacity is 16. It creates no Panel or split.

Server shares terminal creation with split through typed placement. Split allocates five identities, child creation one, and existing-member binding none. Navigation and creation grants, revision, launch/profile/options, Workspace directory/Worker, pending Close and ledger checks precede prepared canonical/runtime commit and dispatch. Pending/final receipts carry real identities; prebuilt bounded results and settlement seals preserve replay and unknown outcomes. Creation neither selects a Client member nor sends input. Layout application and member controls consume this private creation owner.

## Scope and ownership

The native Client admits at most one structural panel mutation — split, move, or close of the
selected leaf — per accepted operation, transports it over the native carrier, and settles its
typed result through the UI mailbox. This reference governs the panel-operation extension of the
[native Tab Session](workbench-client-runtime.md) and the pane-membership collection that holds one
attachment incarnation per visible leaf. Maintain it with `workbench_state/panel.rs`,
`workbench_client/mailbox/panel.rs`, `workbench_client/ui/panel.rs`, the pane record and reconcile
machinery in `workbench_state.rs` and `workbench_state/membership.rs`, the
projection validators in
`workbench_projection.rs`, the connection worker in
`workbench_client/connection/worker/panel.rs`, and the local-client workbench panel modules.

The Client never merges a panel result it cannot correlate. Admission requires a stable Session
with a selected leaf, a free structural-mutation slot, and an unexpired forward deadline. A panel
operation binds its request identity, attached-leaf key, baseline projection revision, desired
attachment, and total deadline once, at admission; nothing may silently renumber them afterwards.

## State and transition contract

| Transition                    | Guard and result                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sample panel intent           | A stable Session samples the user intent under a bounded admission window; sampling never mutates Session state.                                                                                                                                                                                                                                                                                                                                             |
| Refuse panel admission        | Lock contention past the deadline, a queued/in-flight/awaiting structural mutation, a pending refresh or switch fence, a saturated mailbox, identity exhaustion, or no desired leaf refuses admission and preserves all Session facts. Move with no neighbor, or while the Tab is maximized, is a definite no-op refusal.                                                                                                                                    |
| Admit panel operation         | Admission allocates the next request identity and lease serial, freezes the baseline revision/panels and desired leaf into the operation record, and enters the queued stage before submit.                                                                                                                                                                                                                                                                  |
| Submit panel operation        | The queued operation is submitted at most once before its deadline; a submit that reaches the carrier is recorded exactly once.                                                                                                                                                                                                                                                                                                                              |
| Receive panel outcome         | The carrier produces not-submitted, precommit, unchanged, tab-unavailable, close-accepted, a committed fact with its post-commit authoritative snapshot, or an unknown outcome the Server reported for this request alone while the connection keeps serving.                                                                                                                                                                                                |
| Settle an unknown outcome     | A request-scoped unknown outcome ends the operation with the persistent not-sure notice and owes the publication drain one read of the layout, which installs whatever the request left as it would a peer's change; Tab move and create settle the same way. An unknown outcome without a connection, or an answer that breaks the contract, retires the Session as unknown. An operation that may have produced an effect is never automatically replayed. |
| Read post-commit snapshot     | A committed split/move re-reads the authority snapshot at a fresh identity. The exact `r+1` candidate must match the committed graft; a later superseding revision is validated canonically only.                                                                                                                                                                                                                                                            |
| Read tab-unavailable snapshot | A tab-unavailable outcome re-reads the authority: an older revision or a same-revision contradiction is divergent, a missing Tab installs Empty membership, and a newer canonical Tab candidate is accepted through the normal candidate path.                                                                                                                                                                                                               |
| Deposit typed result          | The worker deposits the outcome bound to the operation request, serial and deadline; a deposit that does not match the current operation identity is never placed.                                                                                                                                                                                                                                                                                           |
| Reject stale input            | A deposit or membership/refresh reply carrying a mismatched request, serial, or generation is rejected in place; it preserves the stage, correlation identity, commit fact, attachment, selection, and cache revision.                                                                                                                                                                                                                                       |
| Consume typed result          | The UI consumes a placed result only while request, serial, baseline revision and desired leaf still match the pending operation.                                                                                                                                                                                                                                                                                                                            |
| Merge committed projection    | A committed result whose candidate still contains the operation's selected leaf merges it into the projection cache at the candidate revision; the leaf stays selected and attached.                                                                                                                                                                                                                                                                         |
| Repair superseding membership | A committed result whose later candidate removed the selected leaf while the Tab survives — including a peer's legal close — enters membership reconciliation: it must not retire as divergence.                                                                                                                                                                                                                                                             |
| Enter recovery on unavailable | A committed result with an unavailable candidate parks in panel recovery; the committed fact is retained until a later refresh applies or membership replaces it.                                                                                                                                                                                                                                                                                            |
| Diverge on invalid authority  | An invalid graft, a foreign unchanged move, a tab-unavailable contradiction, or a divergent candidate retires the Session as authority divergence.                                                                                                                                                                                                                                                                                                           |
| Stage membership cleanup      | Membership reconciliation first stages the release of the exact old attachment; cleanup failure or deadline expiry retires with the committed fact retained.                                                                                                                                                                                                                                                                                                 |
| Install repaired membership   | Only after the old attachment is released may the new membership install: Empty when the Tab is gone, otherwise select a repaired leaf; attachable provenance then re-attaches.                                                                                                                                                                                                                                                                              |
| Offer attach reply            | A pending install attach receives a carrier reply — attached, rejected, unavailable, or a protocol violation — before the membership deadline.                                                                                                                                                                                                                                                                                                               |
| Park retryable attach         | A rejected or unavailable attach reply parks the Session in a stable retryable stage: no viewer attaches, the retained commit stays valid, and the operation is never replayed nor re-attached on its own. Protocol replies and deadline expiry still retire.                                                                                                                                                                                                |
| Admit bounded refresh         | With no structural flight pending, a bounded refresh re-reads the authority snapshot; during panel recovery it is the only path that can resolve the retained commit.                                                                                                                                                                                                                                                                                        |
| Apply refresh outcome         | A canonical refresh merges, repairs a missing selected leaf, or installs Empty membership; an unavailable read parks, a divergent read retires. Refresh results are fenced while membership is pending.                                                                                                                                                                                                                                                      |
| Retire and close Session      | UI retirement freezes the pending records and preserves the committed fact; Exit closes the Session.                                                                                                                                                                                                                                                                                                                                                         |

Close `Accepted` removes the leaf from the drawn layout at once, as a Tab close does. The drawn
tree collapses the leaf onto its sibling, the shape the canonical removal yields; the cached tree
and revision keep the leaf until a canonical publication removes it. Several accepted closes may be
on their way at once, in one Tab or in several: each keeps its own leaf out until its own close
settles, whatever the others do and in whichever order they settle, and the drawn tree collapses
every leaving leaf. When the focus was on the closed Panel, the focus moves to the survivor the
canonical install would choose among the Panels the Tab still draws: the overlay return Panel when
one applies, else the closed Panel's ordinal clamped to those Panels. The maximized state of the closed Panel
drops with it. The focus move attaches nothing new, because the survivor must already have a live
viewer or be unbound. Each leaving leaf ends when a canonical publication removes it; a publication
that still carries it keeps it hidden, with the tree re-derived from that publication. When the
survivor has no live or unbound pane, the focus does not move and the leaf keeps drawing until
publication removes it. Refused and `confirmation-required` results never start this overlay. The
canonical install releases the closed Panel's attachment, as before.

When the closes leave no Panel of a Tab to draw, the Tab leaves with them, as in the GUI and as the
close of its last Panel does: it leaves the strip and sidebar, holds its attachments' input and
effects, and the selection moves to the next Tab still shown, else the previous one; without one,
the Panel reads as the empty Workbench. The last Panel to leave keeps the focus as the Tab's last
frame. A close among them that stops shows the Tab again with that Panel, unselected when the
selection moved; a focus left on a leaving Panel moves to the Panel shown again, and a later switch
to the Tab lands on a Panel it draws.

Closing several Panels quickly confirms the next close while an earlier close is still on its way.
Its `Enter` lands while that close's exchange or status read, or a publication read, holds the slot
the submission needs; the Client then holds the confirmed decision with the confirmation drawn and
armed, and submits it as soon as the slot is free, as a confirmed Tab close waits
([targets and confirmation](native-tab-close-sets.md#targets-and-confirmation)). A drifted target
cancels the confirmation with its notice, and a decision still waiting at the bound ends with the
busy notice; the decision is never dropped silently.

From its acceptance the close is retained and followed by its operation,
`workbench.close-operation.read`, under the read pacing of a retained Tab close
([close status](native-tab-close-sets.md#close-status)); nothing is sent again. A read that sees
the close `Closed` ends the follow silently, and the leaf stays hidden until the publication
removes it. A close that stops (blocked, outcome unknown, its observation lost, or the Server
holding no such close) shows only its own Panel again, with its report on the status line, and the
focus stays on the survivor. The report is the one sentence of a Tab close that finally fails,
naming the Panel: `Couldn't close {label}.`, `未能关闭 {label}。`. A later read that finds the close
progressing again leaves the Panel drawn. The publication that removes the Panel ends its follow,
whatever the last read said. Retained Panel closes share the one-at-a-time read pacing, so more of
them never read more often. Between their reads the follows hold no navigation or structure, and
their reads never refuse the Tab's other Panels: their input, attachment and effects carry on. A
Panel whose retained close is still on its way keeps that record and its report and keeps drawing;
a close that cannot be retained starts no overlay, and the leaf keeps drawing until publication
removes it. Closing a Panel whose close stopped behaves as closing a stopped Tab does: once the
Server accepts it again, the record restarts its follow, unreported for the pending delay, and the
Panel stays drawn until a read finds the close `closing` again, when it leaves as at its first
acceptance; a read that still finds it stopped shows the sentence again.

A Tab's last Panel has no sibling to collapse onto. The Server admits its close as the close of the
whole Tab, so its `Accepted` is retained as an accepted Tab close of that Tab instead of this
overlay: the Tab leaves the strip and sidebar at once, the selection moves to the next Tab still
shown, else the previous one, and the close is read and reported as any accepted Tab close is ([close status](native-tab-close-sets.md#close-status)). A close that stops
or loses its observation shows the Tab again with its report and leaves the selection where it
moved. A Tab whose retained close is still on its way keeps that record, and its last Panel keeps
drawing until publication removes it; a Tab whose close stopped restarts that close's follow, as a
re-closed Tab does. Which Panel is last follows the cached canonical tree: while
other Panels of the Tab are still leaving, the Server closes the last drawn one as a Panel too, and
the Tab leaves with all of them as above.

The accepted close of one child terminal is followed the same way, by its operation, and the child
leaves its Panel at once, as in the GUI: from that acceptance it leaves the Panel's count, its list
of child terminals and the member keys and arrows, and a Panel of the active Tab that shows it shows
its main terminal instead, through the ordinary member switch, which takes its
[drawer](tui-shell-layout.md#child-terminal-drawer) away and gives that Panel the keyboard. A switch
that cannot start yet starts at a later tick while the close is on its way, and a Panel of another
Tab that would return to the child returns to its main terminal. A close that stops lists the child
again, with its report naming it, while its Panel keeps showing its main terminal; closed again, it
stays listed until a read finds the close `closing` again. The publication that removes the child
ends its follow.

## Invariants and temporal rules

The single-operation implementation contract requires one selected attachment per operation; exact request/serial/baseline correlation; structural exclusion while a panel flight freezes its baseline; and retention of every known committed fact. Invalid grafts must not apply. A legal superseding leaf removal repairs membership instead of fabricating divergence.

Release the old attachment before installing a replacement. A rejected or unavailable attach parks without automatic replay or re-attach; an invalid protocol reply or elapsed deadline retains the documented retirement boundary. Close acceptance changes only the drawn layout, with the strip once no Panel of the Tab is left to
draw, and, when the closed Panel was focused, the selection, and starts the retained follow of the
close: of its Panel, or for a Tab's last Panel of its Tab; the cached canonical tree and revision wait for publication. Expiry and controlled completion settle or retire pending work. Stale inputs preserve the stage, correlation, commit, attachment, selection and cached revision. The state, mailbox, connection and projection suites exercise these requirements against production code.

The retained pane collection core below checks the shared identity and cleanup protocol separately.

## Pane membership collection

Within one selected Tab the Session holds a pane record per visible leaf, not one attachment. A
logical pane is `PaneKey {anchor, WorkbenchPanelId}`; its physical attachment is
`PaneRef {pane, incarnation}`, minted each time a record's attach target is issued.
`sync_pane_set` reconciles the observed leaf set under one absolute deadline: missing leaves mint
records, re-observed current-anchor departing records heal in place, and vanished leaves depart —
a departing record clears projection and frame bookkeeping while waiting for a disposal proof that
only its own `PaneRef` settles (`settle_pane_detached`). Anchor-level teardown
(`drop_anchor_panes`) replaces a whole epoch atomically through `PreparedDesiredInstall`, while a
same-Tab focus move is local and never departs or re-mints a record. A Panel the Server accepted
closing is hidden from the observed set but is not vanished: its record departs only with the
publication that removes the leaf.

Reconcile attaches each record of the selected Tab that holds no viewer, except the focus, which its
selection attaches, and a definite refusal is not tried again on an ordinary tick. One refusal is
expected: the Server publishes a Panel before its terminal can take a viewer and refuses an attach
until then, as when another program splits a Panel into the shown Tab. A sibling the Server refused
is therefore attached again after 0.3, 1 and then 3 seconds, and after that stays refused until a
new selection of its Tab mints its record again.

Mailbox admission partitions by command scope: input admits only while its pane is the logical
focus at enqueue time; resize and polls admit every exact non-departing incarnation of the
desired set. Every same-Tab focus move republishes the focus pane, including the move a close
settlement makes when a stopped close shows its Panel again, so input reaches the focus the Client
draws. A focus move onto an unbound member, such as a held restore, keeps that set, which
never names the member, and a move onto a terminal its machine stopped keeps it as well: input
then has no pane to reach while the siblings keep polling and resizing. The state owner requests sizes only for attached controlling panes in the visible
set: all unmaximized leaves, or the focused leaf under maximization. Read-only and hidden panes do not resize. An admitted command keeps the `PaneRef` it captured at enqueue — dispatch fences on
that exact reference and does not re-check focus, so accepted input still lands on its original
pane after a focus move and never migrates to the newly focused pane. A requested Workspace or
Context navigation does not move focus until its own refresh lands, so terminal input is refused
with a visible notice from the request until the landing — whether the request waits in the Shell
selection queue or already owns the refresh — and never reaches the pane the user is leaving.
Commands or worker events
that arrive tagged with a retired incarnation — queued before a rebind or settled late — are
dropped or refused at the exact `PaneRef` and never replay onto the re-bound attachment. A poll
result waits as a pending draw until a completed draw on the exact live record stages it;
`FrameApplied` commits only onto the record that staged the frame — a pending draw whose pane
departed settles without feedback rather than fabricating an acknowledgement — and readiness
follows the focus pane alone while background panes attach and render independently. The
Server's per-lane viewer bound, `MAXIMUM_CONNECTION_VIEWERS`, applies across all visible panes,
and read-only panes never acquire control or resize.

A typed viewer `TerminalRuntimeUnavailable` response for an exact live pane disposes that viewer
locally, as does `Rejected{TerminalUnavailable}`, which says the Server holds no slot for it, and
`Rejected{HostRejected}` to a poll, frame feedback or viewport read, after which the Server has
released the slot. A busy Server took nothing: the request is sent again after each pause of
`VIEWER_BUSY_RETRY_PAUSES`, which follows the window client's schedule, within the command's lease,
so one busy pane holds the lease about half a second rather than until its deadline. A poll still
busy past them reads as empty and the next poll asks again; a viewport read, a rows acknowledgement
or a demand leg still busy settles as refused, and a selection request as failed. Any other refusal
of a poll, of frame feedback — a feedback still busy past its retries included, because the frame
flight still waits for it — of the fresh-frame demand after a takeover or of a viewport exit leg
leaves the Server slot under a state the Client can no longer name, so the worker sends `Detach`
first, sent again while the Server stays busy until the command's deadline, and disposes the viewer
once the Server proves the slot released
([native-terminal-viewport.md](native-terminal-viewport.md#commands-and-demand-legs)); each such
refusal writes a throttled `client-fault-contained` record.
For the focused pane this is allowed in `Ready` beside every owner. Close work (a Tab, Panel
or Workspace close confirmation, a retained Tab close, unresolved Workspace close evidence), a
rename or Workspace setup draft, a publication or explicit refresh, a submitted Move, Panel or
Rename with its projection recovery, a Workspace setup or Workspace close in flight, a context
selection, an uncertain Rename and a status-only close carrier read no focus viewer to complete:
parking mid-flight leaves the state each of them reaches when it begins from a parked focus, and
it completes against the parked focus. A pending takeover stays pending: its Worker lease runs
after the lease that lost the viewer, finds no viewer, sends nothing and settles the takeover as
refused, the one answer a parked focus accepts. A Create keeps its operation and request
identity; a pre-marker Poll that loses the focus, or any loss while its committed projection waits
for a later lease, turns its Ready anchor into the unattached anchor a Create begun from the parked
focus holds. A definite precommit result then restores the parked selection, which takes no
geometry, and a committed result cleans up only the live siblings under the old anchor. A staged
membership install, a committed Create's cleanup and a Switch live inside the one Worker lease
that runs them, and that lease serves no focus command, so a loss beside them breaks the Worker's
contract and still retires. A Switch also moves the admitted focus at admission, so a queued
command for the old focus finds it no longer admitted and loses nothing. Starting has no Ready
focus to lose.
A pane notice the record has already moved past is stale and settles nothing, never retiring the
Client: a viewer or grant loss for a record that holds no viewer, an attach failure for a record
that has since attached, or a detach proof for an incarnation the state no longer holds (its
projection is still dropped).
The existing `ViewerLost` fault parks the exact selection. Pane reconcile never attaches the focused pane, so a reconcile planned before the loss
settled cannot replace that fault. A parked focus, whether its viewer was lost, its attach failed
or it never attaches, leaves its siblings working as under `Ready`: reconcile attaches them, and
they keep polling and resizing.
While that exact focused fault remains, each pushed publication hint drains through the existing
debt, including after an early unchanged or refused read; idle time issues no read. Canonical
removal of a parked Panel then uses the existing sibling cleanup and membership installation to
select a survivor or enter `Empty`. No terminal request is replayed or reported successful on loss; other refusal
reasons and transport/protocol failures retain their existing handling.

A lost viewer does not prove that its terminal ended: a Worker may close a viewer whose terminal
lives on. The Client therefore re-attaches the parked focused pane on its own through the same-Tab
switch a reselection admits, with the same panel focused, after a 0.3-second pause; later losses
of that pane wait 1 and then 3 seconds, and one pane gets at most three automatic attempts a
minute. Close work, an armed close confirmation, a pending Refresh, or any other structural owner
defers the attempt without spending it, and the deferral shows no busy notice. Like any switch
from the parked pane, the re-attach first detaches the live siblings under the old anchor, which
then attach again under the new one; a refusal before that cleanup restores their exact
projections and leaves the pane parked, or, when it cannot restore them, detaches them and parks
the pane again while they attach again through reconcile. A terminal that ended settles through
the switch's own snapshot and attach: when that snapshot no longer holds the Panel, the switch
lands on the Tab's surviving leaf, and a failed attach parks as an ordinary attach fault and is not
retried automatically. A reselection still retries at once.

The maximized state is a Client-local per-Tab flag, and it belongs to the leaf it draws: the focus in the selected
Tab, the remembered Panel in a background Tab. Focus moving inside the Tab carries the maximized state along.
When the drawn Panel leaves the Tab by any route, such as the close action, its shell exiting or
another Client's close, the install drops the flag and the surviving leaves return to their normal
layout; the leaf that takes the focus does not inherit it. A hidden leaf leaving keeps the maximized state, and
a plugin overlay still restores the maximized state of its return Panel.

### Worker replacement

While the Session's Server replaces a lost Worker, the Client follows its
[terminal-runtime read](../../../schemas/workbench/README.md#session-terminal-runtime-reads), which
it asks only of a Server whose handshake answer lists `terminal-runtime`; a Server without it keeps
the behavior above.

- `reconnecting`: every running terminal shows `{label} · Reconnecting…` and the description across
  its top rows, and the status line shows Reconnecting…. Keys typed meanwhile are dropped without a
  notice and never sent, and no automatic re-attach starts or spends its budget.
- `serving` again: the Client re-attaches the shown Tab at once through the same switch, under fresh
  deadlines and without the pause, also when the focus kept its viewer but a sibling lost its own.
  The panes of the Areas it draws without the focus attach again as well, through the
  [companion lane](workbench-client-runtime.md). The automatic budget starts over, closed Agent and
  title streams reopen, and nothing announces the return. A later serving revision counts as serving
  again even when the frames between never arrived, since the revision advances only with a change.
- `given-up`: every running terminal shows `{label} · Can't reconnect` while the Server's attempts
  are spaced out, the status notice explains that Orchbee keeps trying, with the key that leaves the
  view, and Exit still leaves it.

A Panel without a running terminal, an ended terminal, a held restore and a failed launch show what
they showed before. An ended or refused stream counts as serving and opens again after two seconds;
the capability is checked again every two seconds, because a reconnect may reach another Server.

### Unreachable machine

The same read names each machine whose remote node serves none of the Session's terminals, to a
Client whose handshake answer lists `terminal-runtime-machines`. While it names the machine a
running terminal of the shown Tab runs on, its own machine or else its Workspace's, that terminal
shows the state after its label and a description across its top rows, and while it is the focused
terminal the status line shows the state:

- `reconnecting`: `{label} · Reconnecting…`, while the Server reaches the node again; the
  description says that the programs keep running on the terminal's machine.
- `disconnected`: `{label} · Machine disconnected`, while a person disconnected the machine; the
  description says how to connect it, with Connect in Settings › Machines or
  `orchbee machine connect`.
- `given-up`: `{label} · Can't reconnect`, once the Server stopped reaching the node; the
  description says that a new terminal on the machine tries again.

To a Client whose handshake answer also lists `terminal-runtime-machine-updates`, the read names
four more states, which any other Client reads as `reconnecting`:

- `updating`: `{label} · Updating machine…`, while Orchbee is installed on the machine; the
  description says that Orchbee is updating it to this computer's version and that the programs
  keep running there.
- `needs-update`: `{label} · Machine needs update`, while the machine's Orchbee is older than this
  computer's and nothing installs it there by itself; the description says how to update it, with
  Update in Settings › Machines or `orchbee machine connect --install`. The TUI's status line adds
  `{machine} needs update · {key} Machines`, naming the key that opens Settings › Machines, and the
  window's row offers Update, which asks for the install as that machine's Update does.
- `local-needs-update`: `{label} · This computer needs update`, while the machine's Orchbee is
  newer; the description says to update this computer in Settings › About › Updates. The TUI's
  status line adds `This computer needs update · {key} Machines`, whose page for the machine offers
  Update this computer, and the window's row offers Update this computer, which opens About and
  checks, as that page's action does.
- `held-by-session`: `{label} · Waiting for another Session`, while this computer's machine hub is
  older than the Server and kept by another local Session of an older version, which only that
  Session's update replaces ([incompatible hubs](machines.md#incompatible-hubs)). The description
  names that Session, as the Session switcher shows it, and the version it runs, says that the
  programs keep running there and that machines connect here by themselves once it updates, and
  says that switching to it updates it, since a TUI or window that shows an older Session moves it
  onto its own version ([TUI](native-action-menus.md#interaction),
  [Desktop](../../desktop/README.md#session-update)); where the Server names no Session, it says
  that switching to an older Session does. While the Session switcher lists that Session, the
  TUI's status line adds `“{Session}” needs update · {key} Sessions`, naming the key that opens the
  switcher, and the window's row offers Switch to {Session}, which switches as the switcher does.

To a Client whose answer lists `terminal-runtime-hub-elevated` as well, the read names one more
state, which any other Client reads as `reconnecting`:

- `hub-elevated`: `{label} · Blocked by admin Orchbee`, while an Orchbee running as administrator
  on this computer started the machine hub, which refuses the standard Server
  ([administrator and standard processes](machines.md#administrator-and-standard-processes)). The
  description says that this Orchbee, such as one opened over SSH or in an administrator terminal,
  keeps the machine connections, so the machine cannot reconnect, that closing it reconnects the
  machine by itself, and that the programs keep running there. Neither client offers an action.

The window's row shows the state without the Tab's label, as its other rows do.

As while the Server replaces a Worker, keys typed there are dropped without a notice and never
sent, and no automatic re-attach starts or spends its budget. Closing a Tab, Panel or the Workspace
there asks first, since the Server cannot read its terminals, and once confirmed closes at once; the
programs end on the machine when its node serves again, before anything there re-attaches
([remote node loss](../../orchbee-server/README.md#remote-node-loss)). Once the node serves again,
the shown Tab re-attaches at once through the same switch, the panes of the Areas drawn without the
focus as after a Worker replacement, and nothing announces the return. A terminal on this computer
or on another machine is unaffected, and the Session's own state, when it is not serving, speaks
over the machine's.

### Stopped terminal

The same read names, to a Client whose handshake answer lists `terminal-runtime-stops`, each
Presentation whose terminal a machine stopped for good, as a [reclaim](machines.md#lent) there
stops every terminal of the Session. Such a terminal keeps its Panel, which shows
`{label} · Stopped by {machine}` with the saved machine's name, or
`{label} · Stopped by its machine` when none is saved under its ID, and a description across its
top rows: the machine reclaimed these terminals, the programs in them ended, and a new terminal on
the machine borrows it again. The stop covers the whole terminal, also while its viewer still holds
a frame: nothing of the last frame it drew or of its cursor shows. The status line shows the state
while its Panel has the focus. Keys typed there are dropped without a notice and never sent, and
nothing re-attaches it or starts it again, whatever the machine does later. The focus moves onto it
and away from it as with any other Panel, by key, by click or from the command line, and while it
has the focus the other terminals of its Tab, one split there later included, attach and draw as
under any other focus. Closing its Tab, Panel or Workspace does not ask, since
nothing runs there. A terminal that ended on its own, a held restore and a failed launch show what
they showed before, and the Session's own state, when it is not serving, speaks over the stop.

A terminal whose machine a person removed from the Session shows `{label} · Machine removed`, or
`Machine removed` without a label, with no description, and is otherwise a stopped terminal.

## Membership and focus fences

A completion acts only on the pane, incarnation and selection anchor it captured, and a late cleanup
never removes a successor. Typed input waits until a pending navigation lands or is abandoned.
Losing the focused pane's viewer never retires the Client: only a lease that serves the projected
focus loses its viewer, never an owner's own lease, and the UI parks exactly the focus whose viewer
the Worker no longer holds. A parked Create keeps an anchor that names the viewer exactly while the
Worker holds it, and every owner settles. The owners' completion against a parked focus is tested at
`workbench_state` and the takeover's skip at the Worker; geometry, payloads, operation receipts and
the complete panel lifecycle stay in those implementation suites. No model explores every order of
these events.

## Terminal settlement

Host `TerminalExited` and `TerminalFailed` records reach only viewers for that exact physical
terminal. Server checks Host epoch, terminal and creation identities; Client checks its projection's
epoch and terminal. Settlement is separate from frame validity: it preserves final pixels, history
and canonical membership, displays the localized exit code when known, and removes input and resize
authority. A controller refusal or typed control-runtime unavailability downgrades only control;
viewer polling remains authoritative for whether readable output is still available.
CLI frame readers consume settlement without invalidating pixels or emitting a projection-blocked
stream reset; their existing output schemas stay unchanged.

Settlement describes every ended terminal that keeps its Panel. An interactive Shell, or a program
created with `closeOnExit`, that exits with code 0 does not keep it: Server closes that Panel, or its Tab when the Panel is the sole leaf,
through the [canonical Close](../../orchbee-server/docs/terminal-tab-close.md#normal-shell-exit),
including when a later viewer attachment first observes the exit. Clients remove the member through
the existing peer-Close path; the last Tab leaves the Workspace's ordinary empty state. Until the
member is removed, the Client holds the pane's closing presentation for at most one second
(`workbench_client/normal_exit_hold.rs`): exit code 0 of a Panel's only Presentation keeps its final
pixels and label, and the status line raises no automatic exit, view-only, connection or viewer-loss
cue. The hold changes no attachment, input, selection or membership and ends when the pane leaves
membership. A pane still present at the bound, such as a non-interactive program that Server keeps,
shows its ordinary settlement; explicitly invoked status and notices still appear.

An exit arriving during setup or an admitted Create also downgrades the retained selection and
clears its controller geometry. Precommit refusal therefore cannot restore a controlling selection
after its Shell ended. No failed input is replayed. Navigation, child-to-primary selection, Create
and Close continue through the existing owners, including with only one ended Tab.

New viewer attachments sample retained Host inventory for settlement, so detaching and starting a
Client again preserves ended output. Host rejects controller attachment to a settled terminal; the
Client keeps the read-only viewer. A definite initial viewer refusal instead parks a stable
navigation view and starts the ordinary command loop. It never creates a replacement terminal or
deletes history. Transport, protocol, unknown-outcome and cleanup failures retain their existing
boundaries.
