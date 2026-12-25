# Windows Client view control

This contract owns native CLI discovery and navigation of a live Client, a TUI or a Desktop window. Each Client owns its selection and maximized state; Server routes bounded requests and retains observations. Canonical Workbench snapshots, revisions and terminal control ownership are unchanged. A routed request does not activate an operating-system window.

Ordinary Workspace/Tab focus shares [Client selection memory](native-context-selection.md): return restores the last surviving Tab/Panel, while explicit Panel or Agent navigation overrides it. History is private to the selected Client and is discarded on restart.

## Identity and publication

An authenticated Client Connection may publish one interactive view. Its Client identity is the admitted nonzero Client Connection generation encoded as 32 lowercase hexadecimal characters, scoped by Session. Server assigns it; generations never repeat during one Server lifetime. Ordinary CLI connections do not publish views. Synchronization has no caller-supplied Client identity and cannot acknowledge another Connection's work.

The view reports its observed Workbench revision, phase (`starting`, `ready`, `busy`, `unavailable`) and a required nullable selection. Selection carries TerminalContext identity, required nullable Tab/Panel identities, an explicit maximized flag and the active Tab panel count (zero without a Tab, positive with a Tab). A Panel requires a Tab; maximization requires a Panel. A ready empty Workbench reports `selection: null`; an empty Workspace reports its real Context with null Tab/Panel. Neither state invents a Context identity. These are Client observations, not additional canonical Workbench fields. `busy` covers the Client's own structural work, modal capture and its own refresh; a background publication refresh prompted by another commit keeps the view `ready`.

Each UI sample has nonzero canonical u64-text heartbeat and view revision. Heartbeat advances with UI sampling; view revision advances when the reported view changes. Coalescing may skip numbers. An equal revision requires equal view content; older revisions or heartbeats conflict. The authenticated connection and its publishing lane own view lifetime; an unchanged idle UI does not send timer heartbeats. Exact view revisions still fence controls. The fence refuses only a real view change: a commit that leaves the canonical snapshot unchanged, such as a control's Submit or acknowledgement, raises no [publication refresh](workbench-client-runtime.md) in a Client, and a background refresh keeps the view `ready`, so no Client steps its view revision in answer to a control's own commit. Closing that lane or the connection retires the view and settles outstanding deliveries.

## Control and acknowledgement

A control command contains operation identity, exact Client identity, expected view revision, minimum observed Workbench revision and one intent:

- Context: select the exact TerminalContext (the CLI resolves a Workspace to its context).
- Tab: select the exact Tab in its context.
- Panel: select the exact Panel in its Tab/context.
- TerminalFocus: select the exact Panel, then show one exact terminal of it; see [Terminal focus](#terminal-focus).
- ContentFocus: select the exact Panel, then show one exact content of it; see [Content focus](#content-focus).
- Peek: show one web address in a Desktop window's Peek; see [Peek](#peek).
- Zoom: set the exact selected Panel's Tab maximized state to an explicit boolean.
- ToggleZoom: toggle that Tab once from the state observed by its UI owner after target activation.
- Layout: read exact target geometry without selecting or resizing; the [layout owner](windows-client-layout.md) defines its observation and budget.

`panel maximize` submits Zoom or ToggleZoom. The Server and Clients keep the zoom names on the wire; every CLI machine document says maximize instead: intent kinds `maximize` and `toggle-maximize`, outcomes `maximize-toggled` with `previouslyMaximized` and `maximize-unchanged`, the view selection's `maximized` and the layout's `maximized` and `unmaximized` members.

Toggle resolution belongs to the Client and is retained for the delivered operation. Equal operation identity and complete command returns its retained observation, including after the Client disconnects. Changed command data conflicts. After receipt expiry, absence does not establish that an earlier command had no effect.

| Transition                 | Guard and observation                                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Submit                     | Current registered Client, exact view revision, available capacity and no active command for that Client; retain `queued`                                                                                                |
| Synchronize                | Only the connection owner publishes its sample; exact queued precondition permits one delivery and atomically records `delivered`                                                                                        |
| Queued timeout             | Five seconds without delivery produces `rejected: expired`; nothing was delivered                                                                                                                                        |
| Client acknowledgement     | Exact delivered operation and owner; retain `applied`, `rejected` before any action, `zoom-toggled` with its prior state, `zoom-unchanged` for a single-Panel `--on`/toggle, or `incomplete` after possible partial work |
| Disconnect before delivery | Remove live view; queued work becomes rejected without execution                                                                                                                                                         |
| Disconnect after delivery  | Remove live view; unacknowledged work becomes incomplete with no claimed final view                                                                                                                                      |
| Caller timeout or Ctrl+C   | Stop only CLI waiting; query the retained operation identity                                                                                                                                                             |
| Completed retention        | Keep completed observations for 60 seconds; only expired completed records may be reclaimed                                                                                                                              |

There are at most 32 live views within the existing Client Connection admission bound, one active command per Client and 256 retained control records. Capacity refusal never evicts pending or unexpired evidence. Delivered work remains owned until acknowledgement or disconnect. Server has no terminal-input, Git or global-focus side effect for a Client command.

## TUI execution

One Windows control lane owns a logical resource scope on the shared admitted carrier and a bounded latest-sample handoff. The first successful Synchronize binds that lane as the physical Client's sole view publisher; failed synchronization cannot claim ownership, and sibling lanes cannot publish or acknowledge for it. A stable commit-invalidation subscription is registered before the first Synchronize. Synchronize is always a one-shot exchange because it can transfer a queued control; the domain owner consumes that response before advancing its sample. Replacing UI samples never replaces a mailbox containing a delivered control. It never blocks the terminal carrier or performs UI mutations from its thread. The UI consumes semantic commands after local input and before drawing, checks the published view precondition, refreshes canonical membership to the command's minimum revision, and uses the existing context, Tab and Panel selection owners. Async attachment and refresh keep their existing owners and deadlines. A context that names another Area of Tabs this window draws, beside the one it focuses or in a box over the layout, takes the keys at once as a press there does, and the next steps show the named Tab and Panel in that Area; one it does not draw takes them when its selection lands.

A background publication read keeps the view `ready` but holds the refresh slot that navigation needs. A step acts only while no refresh holds that slot, on the projection installed at that moment. Every navigation step waits out such a read instead of refusing as `busy`: Panel and Agent mode exit, Context, Tab, Panel, member and maximized-state selection, and the read a minimum revision requests. The wait runs under the operation's original deadline, never renewed, and no further background read starts ahead of the waiting step. Expiry while waiting reports `expired`, rejected before any effect and incomplete after one. The step then revalidates its exact target against what the read installed, so a real concurrent change keeps its explicit outcome, such as `target-unavailable` for a removed target. The delivery-time view revision fence is unchanged.

Local navigation or modal intent interrupts further remote steps. Already accepted native work is not described as undone; interruption after such a step is incomplete. Missing targets, stale views, unsupported states and modal/busy admission have explicit outcomes. Geometry changes re-observe viewport sizes and invalidate pointer hit maps before drawing. Applied acknowledgement requires the requested selection and maximized state to be observed and a successful draw. A failed draw or lost connection cannot fabricate applied success. A viewport too small to present content is busy. `--on` or toggle for a single-Panel Tab returns `zoom-unchanged` after the requested Panel is selected and drawn; it never invents a maximized flag. This outcome requires an observed single-Panel target, `zoomed: false` and the requested minimum revision. Completed draw observations are pinned until acknowledgement, so later local navigation cannot rewrite the receipt.

The lane stops, wakes blocked I/O and joins on TUI exit. Server Session cleanup removes publication and settles retained requests; managed Session stop joins those handlers. Client view/control state is volatile and does not survive Server restart.

The shared connection actor owns physical admission and reconnect; the control lane owns no independent retry loop. Each Synchronize retains its two-second deadline. A request queued while offline is correlated with the generation that actually begins its write, not an earlier generation sampled at enqueue time. Once a write may have begun, a lost response remains outcome-unknown and is never replayed. Only the invalidation subscription is reconstructed; a fresh synchronization can publish a new connection's identity without replaying an old completion. A failed exchange ends the lane. Its exact LaneClose retires the view and settles an unacknowledged delivery as incomplete; closing a sibling lane cannot retire it. Two seconds later the control owner opens another lane, whose first Synchronize publishes the view under a new Client identity, so a computer that was busy or a network that was away for a moment does not cut the window off until it is closed; nothing of the ended lane is replayed. A Desktop window does the same with a pause that doubles from one second to thirty, and at once when a link or a command asks for its identity. A request for an already closed lane is rejected before execution.

## CLI routing and wire boundary

An explicit Client selector chooses that exact live Client. Without it, validated caller Terminal/Worker context selects the unique current view focused on the caller's Panel; when no view is, it selects the unique current view one of whose Areas of Tabs, docked or floating, shows that Panel's Tab, as the view's `shownTabIds` name them or, from a Client that names none, as its selection does. Outside such a context, exactly one current view is required. Missing, invalid, stale or ambiguous context is an explicit failure; there is no most-recent or global-focus guess, so a Desktop window and a TUI that are both current need `--client` as two TUIs do, and so do two views that both show the caller's Tab without focusing its Panel. A view found by its shown Tabs is addressed as `--client` addresses it: a command that names the caller's Panel or Area acts there, while a popup or a configured command keeps the view's focused Panel as its source. Target resolution continues to use canonical Workbench identities.

Synchronize may name the Client's kind, `desktop` or `tui`, and each record then carries it as `clientKind`. A Client names it only to a Server that lists `client-kind`, and a Server shows it only to a peer that lists it, so neither side of 0.1.0-beta.27 meets the member. `client list` and `client get` show the kind beside the Client identity, and a selection failure names the kinds of the Clients it concerns, such as one Desktop window and one TUI; a Client without a kind reads as a Client.

`workbench.client-view` has Synchronize, List, Get, Submit and Read actions, with `workbench.client-view.result` responses. Requests carry protocol version, exchange request identity and Session identity. Synchronize carries required nullable completion; its result carries required nullable next control. Operation identity is separate from exchange identity. Frame kinds 25/26 retain OBWP version 1; request bodies are limited to 16 KiB and results to 64 KiB before allocation. Rust and TypeScript independently validate closed variants, required nullable fields, identity/sequence bounds and cross-field relationships.

A control settled `rejected: stale-view` applied nothing: the registry settles it at Submit or at delivery when the Client's view revision or availability no longer matches, and a Client rejection precedes any action. For every `ClientCommand::Navigate` control — Workspace, Tab, Panel, terminal and directional focus, zoom, resize, split ratio, layout and Agent focus or attention — the CLI then reads a fresh snapshot, selects the Client and resolves the intent again under the original deadline, at most three times. It submits again only when the Client and intent are identical, under a fresh operation identity, because the registry retains each refusal under its operation identity and would replay it or report a conflict. A caller-supplied `--request-id` names the operation and is never replaced, so that control is not submitted again. `incomplete: stale-view` may follow partial work and, like queued, pending and unknown outcomes, is never submitted again. Swap does not retry.

The boundary is additive within one Client ↔ Server protocol generation, and the handshake refuses a peer whose protocol differs, so an older build never silently reinterprets new messages. Rolling back discards only volatile view/control observations; it does not change canonical Workspace or terminal state. A Desktop window publishes its view as the TUI does and runs the Workspace, Tab, Panel, terminal and content focus, maximize and split-ratio controls; it rejects any other control, such as a resize, directional focus, a layout read or a popup, as `unsupported`, and so content focus on a Panel of a floating Area of Tabs, which its view does not yet report as shown. For such a window the CLI [names the exact Panel or ratio](#direction-and-resize-in-a-desktop-window) of a directional focus or a resize, and takes what the window shows from its `workspace-view` read. Content focus shows the named content in its Panel, a terminal content named by its main terminal, gives it the keyboard as terminal focus does, and answers `target-unavailable` for a Panel that does not hold it. The TUI publishes its view and runs the whole control lane on every platform. macOS admits the whole contract, with the same documents and exit codes, and cancels through the CLI interrupt-pair port. Linux admits only the read-only `client list` and `client get`, cancelled the same way; navigation, swap and reading a Client control with `operation status <id>` stay unsupported there.

## Client viewport observations

Windows Panel list/get with an exact Client reads that Client's installed primary-terminal
viewports through `viewports`, an ordered batch of 1–16 unique Panel IDs. `viewport-read`
returns the canonical revision and each Panel's nullable primary terminal identity plus an
observation: unavailable (`not-attached` or `frame-unavailable`), pending (`entering`,
`awaiting-window`, `recovering`), or observed (`live` or `history`). Inactive or unbound Panels
never acquire viewers for a query. Only the current primary incarnation contributes.

Observed sources preserve Host epoch, attachment, generation, revision, columns, screen,
total rows and starting row. Scroll counters are canonical decimal uint64 strings;
`viewportRows` is the Client's cell height, not a possibly shortened history response.
`maxOffsetFromBottom = max(totalRows - viewportRows, 0)` and
`offsetFromBottom = maxOffsetFromBottom - min(startRow, maxOffsetFromBottom)`.
Live primary screens start at scrollback; alternate screens have zero scrollback.
History uses the same generation/geometry-fenced installed window the painter can read.
Pending recovery or missing data never fabricates a bottom position.

This read may execute while the Client is Busy, including history browsing, without relaxing
navigation or mutation admission. Starting/unavailable views cannot produce viewport success. Exact
view revision, one pending operation and canonical membership checks remain required. The UI takes
no attachment, input, resize, navigation, history-read, acknowledgement or paint effect. A batch
retains at most 12 KiB; the Server reserves that amount before admission. Existing frame kinds and
16 KiB request / 64 KiB result limits remain unchanged. Rust, TypeScript and schema/corpus bindings
agree; the additive contract requires matched cohorts. State is volatile; rollback has no durable
migration.

## Model and evidence

The Server registry deterministically owns admitted generation, Client samples, monotonic time,
queued/delivered commands and completed observations. The authenticated carrier is an adapter. TUI
owns ordered semantic steps, the connection lane owns transport/joining, and CLI owns selection, one
submission per operation identity, the bounded stale-view retry and bounded waiting. No owner writes
another’s private state.

Same-author checks do not imply independent review.

### Targeted maximize toggle

`ToggleZoom` is an exact target intent. The UI captures the target Tab's prior maximized state once after activating that Tab, then preserves that decision across Panel focus and subsequent ticks. `ZoomToggled` carries `previouslyZoomed` and a successfully drawn observation with the inverse maximized value. It cannot acknowledge a plain `Zoom` intent. Single-panel targets report `ZoomUnchanged`; they do not claim a toggle occurred. Interrupted navigation remains incomplete, and status reads never execute another toggle.

Layout reads use the same one-delivery lane but complete with `layout-read` without a draw
acknowledgement. Dedicated frame kinds 27/28 carry their larger bounded payloads.

### Directional Panel focus

After entering a context or Tab, exact Panel navigation may find the destination viewer still attaching or completing setup. It waits for that existing owner within the original operation deadline, without reattaching or renewing the deadline. Missing membership, a definitely unavailable binding or a faulted non-live viewer fails explicitly. Local interruption still stops further steps and preserves partial-effect truth.

`panel focus [source] --direction left|right|up|down` resolves a neighbor from the exact Client's unmaximized cell geometry before any navigation. It uses the [Panel layout](windows-client-layout.md) Snapshot, membership, visibility, revision and ordering rules. The source may be in an inactive or unvisited Tab. An unavailable or hidden source fails explicitly; it cannot establish that no neighbor exists.

At the edge of the source's Area of Tabs the move goes on into the Area beyond that the layout names, landing on the Panel it names there, as the TUI's keys do. The CLI asks for this, with `acrossAreas`, only from a Server that lists `workbench-areas`, which leaves it out of the control it delivers to a Client that does not; without it the move stays in its Tab.

No neighbor and no Area beyond complete as `direction-unchanged`, carrying the source `layoutRevision` and unchanged Client view, without selecting the source context or Tab, changing focus or the maximized state, attaching, resizing or requesting a draw. The source revision must meet the command minimum; an unrelated currently selected context need not advance to that revision. When the source Tab is selected, its layout revision equals the sampled view revision.

A found neighbor is captured once as an exact destination Panel. Existing ordered selection and draw acknowledgement execute that fixed destination, preserving the original directional intent in the receipt. Further ticks, viewport changes, status reads and replay never perform another directional step. `direction-focused` carries the destination Panel and observed view; that destination differs from the source and matches the requested context, Tab and minimum revision, or, for a move across Areas, lies in another Area. A found neighbor already focused still produces this outcome after a draw. The maximized state is preserved. Local interruption and membership loss use existing rejected/incomplete semantics; no OS window activation is performed.

Both new completion variants use ordinary bounded frames 25/26. Rust, TypeScript and JSON Schema
reject unknown variants and fields; semantic validators reject a directional result for a different
intent, a source-as-destination, a mismatched view and a stale source revision. The Server retains
the original operation and never resolves geometry itself. No-neighbor behavior preserves the
current selection; cell chrome and authenticated Client routing remain owned by Orchbee.

`panel resize [panel] --direction left|right|up|down [--amount <number>]` adjusts one eligible split border, preserving focus and the maximized state. `layout set-split-ratio [--tab <tab> | --panel <panel> | --current] --path root|0.1 --ratio <number>` sets an exact binary split path. Each routes to one TUI or Desktop window and retains a `layout-adjusted` receipt. Selected changes wait for a draw; inactive changes store without navigation. Finite ratios clamp to 0.1–0.9, and finite resize amounts normalize to an absolute magnitude at most 0.5 (default 0.05). Server commits ratios into shared Workbench state and checkpoint v1; all Clients project them at their own viewport sizes. Client focus, maximized state and control remain local. See the [layout contract](windows-client-layout.md).

### Direction and resize in a Desktop window

A Desktop window takes exact targets alone, and what a direction names is in the split trees every Client shares. For a Client of kind `desktop` the CLI therefore resolves both commands from the snapshot, laid out unmaximized in a nominal square with the TUI's neighbor ordering, whatever the window's size or maximized state:

- `panel focus --direction` submits a `panel` control for the neighbor, which completes as `applied`. Past the edge of a docked Area of Tabs it reads the window's `workspace-view` and lands on the focused Panel of the Area beside it. The File Bar and an Area hidden on its own leave their place to the next Area; the Areas behind a maximized one keep theirs. A Session or window without that read keeps the move in its Tab.
- `panel resize` submits `set-split-ratio` for the nearest split above the source whose divider lies on the requested side, else the nearest on that axis, with the resulting ratio and that split as `expectedSplit`.

Where no Panel or no split stands in that direction the CLI submits nothing and succeeds with the observation `{"kind":"unchanged","reason":"no-neighbor"}` or `"no-split"`. A window that drew a later Workbench revision than the snapshot is read again under the stale-view retry above.

## Agent navigation

Windows `agent focus <target> [--client <id>]` resolves a canonical Session or terminal-backed Agent to one navigable primary Panel. One `agent-focus` control retains the exact Agent and Presentation identity through Client navigation and completion. The Client rechecks its observation; a physical target also requires its matching Host frame. Successful explicit focus marks current known versions in the selected Tab seen, including an already-focused target and outer focus loss. Ordinary paint keeps its existing rules. `--request-id`, `--detach`, the 30000 ms default total deadline and retained status recovery remain unchanged. Starting or Unavailable Clients refuse before Agent reads; Busy can enter the one-shot mode-exit preflight without discarding submitted operations. History waits for recovery and a fresh live frame; loss/replacement yields rejection or incomplete navigation, without retargeting. `orchbee.client.control` v1 carries this operation; no OS window activation occurs. The [Agent navigation contract](native-agent-navigation.md) owns identity, acknowledgement and final acceptance.

## Terminal focus

`terminal focus <terminal> [--client <id>]` shows one exact terminal of a Panel in one Client and gives it the keyboard: the Panel's main terminal, which closes the Panel's drawer, or a child terminal, which the drawer then shows. The CLI resolves the terminal against one snapshot, as `terminal close` does, to one `terminal-focus` control naming its context, Tab, Panel and Presentation; `panel:0x<hex>` names that Panel's main terminal. The TUI checks canonical membership down to that Presentation before any mode cancellation, runs the mode-exit preflight and the ordered Context, Tab and Panel steps of Panel focus, and then selects the named terminal. The Desktop shows the same target and terminal and moves keyboard focus to the terminal it shows. `applied` requires a Ready view of that Panel, the named terminal shown and a successful draw; a terminal that leaves the Panel first yields rejection or incomplete navigation, without retargeting.

The `terminal-focus` capability gates the control both ways. A CLI refuses a Session whose Server does not list it as incompatible before anything is submitted. A Client whose handshake lacks it, such as 0.1.0-beta.27, cannot decode the control, so its Server settles one as `rejected: unsupported` at Submit instead of delivering it.

A Client view names its Panel, not the terminal that Panel shows, so `client list`, `client get` and the receipt report the Panel only. `panel current` reads the shown terminal from a TUI through the passive `presentation` read and from a Desktop window, which refuses that one, through its `workspace-view`.

## Content focus

`content-focus` names one content of a Panel by its context, Tab, Panel and `contentId`, which for a terminal content is its main terminal's Presentation ID. The TUI checks canonical membership down to that content before any mode cancellation, answering `target-unavailable` for a Panel without it, runs the mode-exit preflight and the ordered Context, Tab and Panel steps of Panel focus, and then shows the named content in that Panel, in this window only, a terminal content by its main terminal. The Desktop shows the same Panel and content, bringing a floating window it stands in out of picture in picture and above the others, and moves keyboard focus to that content: a terminal's input or a file's editor. `applied` requires a Ready view of that Panel, the named content shown and a successful draw. The `workbench-areas` capability gates the control: the Server settles one for a Client whose handshake lacks it as `rejected: unsupported` at Submit.

The TUI sends one from a file card's Open in Desktop button or a page card's Show in Desktop button. While a card shows and the Session serves the Area commands, its control lane lists the Client views every two seconds, since a Desktop window that opens or closes, or an edit saved, commits nothing the lane wakes for, and the button is enabled while the last list names a current Desktop window. The same list's `unsavedContents` name the files a card marks as holding unsaved changes in another window. A press lists again and submits `content-focus` for the card's content to the first current Desktop window that list names, against that window's view revision and the card's Workbench revision. The lane does not follow the operation past Submit: a queued focus needs no word, while a list naming no Desktop window, a refusal at Submit or a failed exchange leaves a notice.

## Peek

`peek` names a web address, the machine its page runs on, a browser profile and, optionally, the terminal that opened it. A Desktop window shows the page in its Peek and answers `peek-opened` with the page's content ID, or `peek-busy` while the person uses its Peek; the TUI shows no web page and answers `unsupported`. The `workbench-web-pages` capability gates the control.

The TUI sends one from the [Peek box](tui-shell-layout.md#peek-box)'s `d`, with the Default profile and the clicked terminal as opener. While the box shows, the control lane lists the Client views as it does for a card. A press lists again and submits `peek` to the first current Desktop window that list names, against that window's view revision and the window's Workbench revision. Unlike a content focus, the lane follows the operation: the window asks it to read the operation every 250 ms until the Desktop window answers, and stops waiting after 15 s, since a delivered control the window never answers stays delivered.

## Client-relative Workbench queries

`workspace list/get`, `tab list/get` and `panel list/get` accept optional
`--client <id>`. Without it, queries keep their canonical headless projection, except that
when exactly one current Ready Client exists, its published selection answers `focused`. That
adds one Client list and no Client read, fence or provenance; with no such Client, or several,
`focused` stays null. With it, one exact current Ready Client supplies global `focused` flags; Panel reads also
admit Busy for the read-only viewport contract above. Workspace
rows also carry `activeTabId`, including the remembered selection in inactive
Workspaces. Null means an empty context. Focus means selected in that Client, not
operating-system window focus. Missing, inadmissibly busy, stale or ambiguous facts fail; no
other Client is substituted.

A Client that refuses a read as `unsupported`, as the desktop window does for each read of these
queries, does not fail the query. `focused` still comes from its published selection, while Workspace
`activeTabId` stays null and each Panel `scrollObservation` and Agent Session `client` is
`{"kind":"unsupported"}`.

The read-only `Selections` intent carries 1–128 unique TerminalContext IDs. The
TUI resolves current selection or its private navigation memory against one fresh
canonical snapshot: keep a surviving remembered Tab, otherwise use the same first
Tab fallback as normal context reentry. It neither visits the context nor updates
memory. `NavigationRead` preserves requested order, canonical revision and the
Client observation. A payload is bounded to 16 KiB and uses the existing retained
control operation, 64 KiB result envelope and Server capacity accounting.

The CLI resolves query targets first, reads batches on one admitted connection,
checks exact request/context identities and membership, and verifies an unchanged
canonical revision and Client selection before emitting one result. The Client's view
revision also steps when an unrelated commit refreshes it, so it is not fenced: a read the
Client refused only as stale or busy is addressed again, under a new operation ID, at the
Client's current view revision, at most eight times in all. One total five-second deadline
and signal owner cover every phase. No partial success, operation replay, navigation,
acknowledgement, terminal attachment or input effect occurs. Selected results include Client/operation/view provenance; unselected
results never invent active fields and carry `focused` only from a sole Ready Client. Cancellation closes the connection
and exits130; unavailable or changed observations retain typed failures.

Agent summaries, Panel process/title and Client scroll use their separate observation owners;
Workspace worktree and reported metadata remain dependent joins.

## Exact Panel Presentation observation

The scalar passive `presentation` intent reads one Panel's current native member without
changing focus or input ownership. `presentation-read` carries the canonical revision and
Panel ID plus a required nullable member: Presentation ID, exact binding, existing local
attachment generation and pane incarnation, and the installed viewport observation. The
payload is bounded to 4 KiB; Server reserves this capacity before admission and validates the
Panel, minimum revision and Ready/Busy completion view before retaining a receipt. No local
member yields null; a stale binding cannot borrow another member's frame. This operation
cannot complete as applied navigation.

The [current Panel contract](native-current-panel.md#exact-current-presentation-for-process-information)
owns Windows process-info/current composition and their before/after member fences. Client control v1
admits this intent. Existing primary `viewports` reads retain their meaning.

Unbound native members extend the passive selection as a strict alternative containing only
`presentationId` and nonzero `selectionGeneration`. They have no attachment, binding or viewport;
null remains absent local membership. Native stable-state and canonical identity checks precede
publication. Control v1 exposes this alternative, while existing bound/null receipts remain v1 and
Neither variant acknowledges attention or changes focus.

## Explicit focus acknowledgement

A successful Workspace, Tab, direct Panel, directional Panel or Agent focus acknowledges the
current known attention versions of every Presentation in the selected Tab, including hidden
siblings and an already selected target while the outer terminal is unfocused. The existing
Client attention owner performs this once after the matching Ready draw. An empty Context has
nothing to acknowledge. No acknowledgement is queued for later observations or another Tab.

The controller uses the resolved directional destination; no-neighbor returns without navigation,
draw or acknowledgement. Read-only queries, maximization and resize do not acquire this explicit effect.
A decoded human input intent or deadline expiry before the completion draw prevents acknowledgement;
retained rejected/incomplete outcomes still describe any navigation already performed. Agent focus
keeps its exact subject/member/physical-frame validation. No OS activation or terminal input occurs.

Workspace/Tab navigation while a modal surface is open remains a separate obligation.

## Panel focus mode exit

Direct Panel focus and a resolved directional neighbor may enter a Busy Client for one cancellable
mode-exit preflight. Before cancelling any draft or shell surface, the control lane reads one fresh
canonical Snapshot and the Client validates Session, minimum revision and exact Context/Tab/Panel
membership. A missing, denied, stale or unavailable target leaves modes untouched. Directional
geometry resolves once before mode exit; no neighbor returns unchanged without a draw or acknowledgement.

Panel and Agent focus share the existing Client-owned exit sequence: cancel unsent dialogs and
shell modes once, request history recovery through its viewport owner, wait for recovery and a
fresh live frame, then navigate and acknowledge after the matching Ready draw. Stable unbound
selection is admissible without creating an attachment. A background publication read is waited out
first, as in [TUI execution](#tui-execution). Submitted mutations, the Client's own pending refresh,
close settlement, retirement and an undersized viewport refuse before cancellation. A new mode,
human input or expiry interrupts the request; retained incomplete outcomes report any earlier mode
or navigation effect. History buffers and submitted operations are never discarded to manufacture readiness.

Workspace/Tab focus does not acquire Panel mode dismissal. No wire fields, public schemas, OS
activation, terminal input or persistent state are added.

## Plugin overlay handoff

The matched native cohort accepts a private `overlay` intent with exact context/Tab/Panel/Presentation, expected binding, required nullable return binding and prior maximized state. The Client reserves one of 32 transient records before changing focus, and acknowledges only after the normal observed/drawn focus and maximized-state path. Canonical removal restores the exact surviving return member and prior maximized state only while the overlay still owns focus; navigation, manual maximization and rebinds remain fenced. The isolated cancellable lifecycle lane observes full Host identity without input/resize or exclusive Close authority, retains uncertain Close identities and joins on shutdown. [Windows plugins](windows-plugins.md#overlay-lifecycle-model) owns the lifecycle contract. Known public Overlay answers use v1. This adds no Desktop or OS-window activation.
