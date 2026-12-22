# Native terminal creation

## Inputs and ownership

`tab create` and `panel split` create one canonical resource before optional shared ratio and Client-local
work. They use an existing Session; they never start a Session or retry an uncertain creation.
`--focus` and `--no-focus` are exclusive, with no focus as the default. `--client` names one exact
interactive Client. The total `--timeout` defaults to 30000 ms and admits 1 through 3600000 ms.
There is no detached mode or caller-supplied creation identity.

`tab create` accepts `--workspace`; omission uses the validated calling Panel's Area of Tabs, then an unambiguous current Client's selected Area. With `--workspace`, the Tab opens in the caller's Area when the caller sits in that Workspace, else in the Workspace's first Area; a caller that cannot be read only leaves the first Area. There is no Workspace-less destination. `panel split` accepts an optional positional Panel or exclusive `--panel` / `--current`; omission uses validated caller context, then the selected Client's Panel. Explicit Client routing ignores caller environment. Partial, malformed or stale caller identity never falls back to another target. Explicit destinations with no Client work remain usable headlessly. Multiple viable Clients are an error.

Creation labels are optional. The native fallback is the context's Tab count plus one for a Tab,
or the owning Tab's Panel count plus one for a split, captured from the preflight Snapshot; a child
terminal takes the lowest number from 2 that neither the Panel's main terminal nor any of its child
terminals carries as its label, so a closed child never leaves two terminals with one label. It is
the raw creation label. An omitted Tab label also requests [automatic positional naming](native-tab-labels.md);
explicit numeric names remain fixed. Split labels remain creation fallbacks. Existing geometry,
exec/args, profile and environment validation retain their owners. Windows directory policy is
resolved before creation as specified below; explicit paths remain per-launch overrides.

`panel split --ratio` supplies the first child's share, independent of split direction. Finite
numbers clamp to 0.1–0.9. Server stores the ratio in the canonical split and restart checkpoint; every Client projects
the same proportion at its own viewport size. A ratio does not imply focus.

The invocation parser owns optional input. The CLI creation workflow fixes exact identities and
owns phase order. Existing Workbench mutation resolution and typed Tab/Panel creation carriers
own the one canonical command. Server/Worker/Host retain topology, launch and terminal lifecycle.
The selected Client, a TUI or a Desktop window, resolves ratios through existing Client control; Server owns their canonical commit, while focus stays local. No owner acquires another's state.

## Workflow and guards

| Phase     | Guard and result                                                                                                                                                                                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preflight | Parse every input; arm interruption; admit one session and read one Snapshot. Resolve explicit/caller targets. Select a ready Client before mutation whenever routing, ratio or focus requires one.                                                                                                                                                        |
| Create    | Submit one exact canonical Tab create or Panel split. Preserve its Pending/Created launch facts and allocated identities. A `revision-mismatch` repeats Preflight on a fresh Snapshot and submits again only the same creation; other refusals and unknown outcomes stop all later phases.                                                                 |
| Observe   | After a known commit, observe the original Client at or beyond that revision; unchanged empty views can use command-driven refresh below. Context, Tab, Panel and maximized state must remain selected as before; only the count increase caused by this creation is allowed. An empty destination may naturally select the exact first created Tab/Panel. |
| Ratio     | Read one fresh canonical Snapshot, locate the committed split and both ordered slots in the original Tab, and submit one path setter carrying that exact expected identity. A replaced split or slot is a refusal, never a different target.                                                                                                               |
| Focus     | If requested, observe the original Client again and submit one focus to the newly created Panel. Existing view-revision, interruption, attachment and draw guards apply.                                                                                                                                                                                   |
| Finish    | Report canonical creation separately from requested Client effects. A later failure, signal or deadline never hides a known creation or ratio result.                                                                                                                                                                                                      |

All phases share one absolute deadline. Reads may poll within that budget; canonical and Client
submissions are never replayed. The one exception is the stale-view retry of the
[mutation contract](native-cli-query.md#mutations): after a definite `revision-mismatch`, Preflight
runs again on a fresh Snapshot and derives the parent target, label, directory and its source,
plugin context and Client again, until the deadline; the canonical command is submitted again,
under a fresh request identity, only when every derived value and target but a native fallback label
is identical, and otherwise the refusal stands. A folder followed from a Panel is read once and kept
while that Panel stays the source. So creations started together all succeed, each with the next
label. Later phases then use that attempt's Snapshot and Client. Signals stop future phases
and waiting, not already accepted effects.
There is no automatic close, inverse ratio or other compensation. Known canonical commits survive
all later failures. An unknown canonical result never causes a speculative ratio or focus.

Empty views have no terminal poll to carry publication hints. When the original empty selection is unchanged and its observed revision has not regressed, submit the pinned Client command to drive the existing refresh instead of waiting for a publication that cannot arrive. The command still carries the post-create minimum revision and freshly observed view revision. If the empty view already displays its first Tab, only this exact created Tab/Panel transition is allowed.

Client selection is compared at observations; selection ABA between observations is not detected.
Each Client submission also carries its freshly observed view revision. A concurrent canonical
change can make the captured path stale; the expected split/slot identity prevents it from adjusting
another split. Selected ratio changes require drawing; inactive ratios store without selecting.
Focus and ratio are not atomic with creation or with each other. A successful draw is not a Host
resize acknowledgment. The canonical terminal launch may still be pending or have failed.

## Receipts and recovery

Windows creation emits `orchbee.creation.result` v1 after a known canonical commit. It preserves
the existing canonical `source` and `result` facts and separately records `postCreate`: requested
ratio/focus, exact Client when needed, each submitted Client observation, stage and failure.
Only completion of every requested Client phase is process success; a canonical commit alone does
not imply requested focus succeeded. Headless creation with no requested Client work is complete
after the canonical receipt. Failures before a known commit retain the existing mutation failure
envelopes, including request identity and outcome-unknown semantics.

JSON emits one complete bounded document to stdout. Failed text output goes to stderr and includes
known effects. After an incomplete result, inspect the returned identities and current state before
choosing a follow-up; repeating creation may create another resource. `operation status <id>` can
observe a submitted Client operation. No durable workflow journal or restart restoration is added.
The catalog exposes the current documents and command paths.

## Evidence and compatibility

Terminal creation supports optional current targeting, default
no-focus, explicit focus/no-focus and split-ratio behavior. Native IDs, Client routing, numeric
creation labels, f64 normalization and volatile Client ratios remain explicit native
contracts. Dynamic positional naming and persistent
default settings are not claimed by this contract.

Windows named-pipe process traces fault each phase and assert no replay and known-effect retention;
a stale refusal is submitted again only when the derived label and target are unchanged. Both
canonical carriers exercise cancellation wake. Two real Windows TUIs check headless/default/explicit
focus, nested ratios, existing terminal identity and other-Client isolation. Same-author review is
not independent review.

The additive Client guard requires a matched development cohort; older strict readers may reject
it. Existing explicit non-Windows creation keeps its former route; new platform runtimes are not
added. There is no durable migration. Source rollback is coordinated; already created resources
remain user-owned and are closed only by an explicit later action.

## Windows directory resolution model

`--cwd` accepts a path or `follow`, `home`, `current`, `workspace`. Omission means `follow`. An
absolute path goes as written; a `~` path starts from the home folder and a relative one from the
CLI's current directory, resolved once the new terminal's machine is known. A path, `home`,
`current` and `workspace` explicitly bypass source observation; `workspace` retains the existing Server default: the Workspace's current
directory (its first terminal's directory, else its primary Directory), or the Worker home. The CLI resolves a policy into existing launch options before submitting creation.
For a new terminal on another machine than the command's, `home` and `~` are that machine's home,
and `current`, a relative path and an absolute one in another system's form are refused, as
[command routing](machines.md#command-routing-contract) describes.
There is no new Server setting or retained directory policy.

Follow uses the exact split source Panel. For a Tab it uses only the validated caller or already
selected Client's Panel in the destination context. Explicit headless Tab creation does not select
a Client to invent a source. A read-only viewer samples the exact primary Terminal's Windows Job;
only the row matching its root PID supplies cwd. It never uses an arbitrary child/Agent process.
A missing source or known unavailable/unusable root cwd retains launch defaults, and so does a
source whose main terminal runs on another machine than the new terminal: a folder names a place on
one machine only. The new terminal runs on the machine its creation names, otherwise a Tab on its
Workspace's, a split on its Tab's, and a child terminal on its Panel's main terminal's; such a
source is not sampled. A sampled cwd is usable when it is absolute in either system's form, since
it names a folder on the new terminal's machine, whose Worker validates it. Denial, invalid
protocol, lost transport, interruption and timeout stop before creation. No failed read causes a
canonical retry. Attachment drop/detach, reads and mutation share the command deadline.

| State     | Permitted transition and evidence                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Parsed    | Policy syntax is resolved before effect; other creation inputs keep their existing validation.                      |
| Targeted  | One Snapshot fixes context, Panel and primary Terminal; unrelated Client selection is never used.                   |
| Observing | One cancellable viewer sample has no controller, focus, resize or terminal input effect.                            |
| Resolved  | A usable absolute cwd becomes the per-launch override; a known absence retains launch defaults.                     |
| Creating  | The Snapshot revision and canonical carrier fence the submission; a retry keeps the cwd of the same source.         |
| Finished  | Creation receipt v1 records requested policy, observed source/path and source Panel separately from launch success. |

Process cwd is a point-in-time observation, not a lease; a later process-directory change is allowed.
Directory existence can change before launch, whose existing typed failure remains authoritative.
For Windows interactive PowerShell, the Worker-owned prompt integration synchronizes FileSystem
location into process cwd. It applies only to recognized PowerShell/pwsh launches with no arguments
or the exact NoLogo/NoProfile/NoExit switches. Existing terminals and arbitrary startup commands
receive no retrofit; their observable process cwd may differ from a shell's private location.

Existing phase ordering remains unchanged after directory resolution. Persistent configurable
defaults remain separate; [automatic positional Tab labels](native-tab-labels.md) preserve raw
creation facts. The receipt version requires a matching cohort; rollback does not rewrite user
profiles or existing terminal processes.

## Plugin overlays

Windows plugin overlay creation uses an active-Client horizontal split and one guarded focus and maximized-state handoff. A passive member read pins the return Panel’s actual primary/child Presentation and binding before creation. Creation v1 records the overlay request. The current receipt includes the Overlay control answer. A stale member, failed focus handoff or unknown reply preserves known creation and never repeats it. [Windows plugins](windows-plugins.md#overlay-lifecycle-model) owns transient return chains, natural settlement, canonical removal and popup exclusions.

## TUI failed launches

A stable selected member without a viewer can create a Tab, navigate and close through the normal
structural owners. Create captures either a Ready, Empty or Unattached origin. A definite precommit
refusal restores the exact original selection and unattached phase. A known commit still cleans
every old sibling attachment before installing its new selection. Failure never authorizes a replay.
Client view readiness describes workspace operations independently of terminal input availability.

TUI Tab creation captures the observed profile name from the current default or the one-shot
creation choice, and pins a custom executable and its literal arguments into the existing launch
selection when they fit its bounds. Larger saved defaults and ordinary SystemShell defaults
retain Worker resolution and generic feedback. Failure feedback retains only the name and
executable, keyed by the created Presentation; it does not retain arguments, environment or raw
errors. Changing settings cannot relabel an earlier failure. These Client-local descriptions are
bounded by known canonical membership and disappear with the Client; other failures use generic
guidance when no captured description exists, without claiming a known profile identity.

A Tab whose launch failed on another Client is explained by the snapshot's Server `launchFailure`.
Every Client selects that member without attaching, shows the failed page with the recorded
executable and an unknown profile, and offers Create Tab or Close in place of a retry. A failure
first observed during a retryable attach shows the failed status instead of terminal unavailable.

When the `launchFailure` names the folder the terminal was to start in and its cause, the failed
page, whichever Client created the terminal, names neither profile nor executable and shows only
the copy-mode binding: it says the folder does not exist, is not a folder, or cannot be accessed.
For a terminal on another machine it names that machine by its saved name, or as this terminal's
machine once no saved name remains. The folder and the same next steps follow.

The failed page wraps the profile, executable-path guidance and Settings → Launch profiles repair
steps. It displays effective Settings and copy-mode bindings; invoking copy mode here copies the
diagnostic text through the existing bounded clipboard queue. Its exact pane identity fences queued
delivery, and leaving the failed selection cancels undispatched copies. Repairing a launch profile
or selecting a working default lets the user create directly from this page, including when it is
the only Tab. Close keeps its existing confirmation path. A failed child terminal's page names a new
child terminal and closing that child, which closes it alone, never its Tab or Panel; where the
Session closes no child terminal alone, it names no close. Its status line offers the Actions menu,
which holds both, in place of Create Tab.

## TUI held restores

A Panel whose checkpoint restore found its saved directory unavailable is selected without
attaching and shows a placeholder instead of a terminal: "Directory unavailable", the saved path,
and Retry, Start in home folder and Close. This holds whether the Panel is selected at startup or
focus reaches it from a live Panel of the same split by pointer, by key or by `panel focus`: the
Client stays connected and the live Panels keep their terminals. While it has focus, the status line
names the state in the same words, "Directory unavailable", with its warning marker; an unbound
member that no restore holds keeps the empty-slot hint. Retry is focused first; Tab, Shift+Tab and the left and
right arrows move between the buttons, and Enter or Space activates one; other keys are refused as
for any unattached member. A pointer press activates a button on release. Retry and Start in home
folder send one `panel.restore-terminal` at a time and keep the buttons disabled until the reply.
Retry while the directory is still missing shows "Couldn't find the folder."; Start in home
folder for a Panel whose Agent conversation was waiting shows "Couldn't resume the Agent
conversation."; any other refusal shows "Couldn't start the terminal.". A failed launch then shows
the ordinary failed
page. For a main terminal Close is the ordinary Panel close, with its confirmation path; for a child
terminal it closes that child alone, as Close child terminal does, and a Session that closes no
child terminal alone shows no Close. Nothing retries automatically. The [checkpoint owner](../../orchbee-server/docs/workbench-checkpoint.md#held-restore)
owns what the hold keeps.

A terminal that had [ended before the restart](../../orchbee-server/docs/workbench-checkpoint.md#ended-terminals)
is held the same way, in a pane or a child terminal's drawer, and its placeholder says how it
ended, such as "Terminal exited before the restart · code 3", then the folder a new shell starts
in, when it names one, and Reopen and Close. The status line names it as Terminal exited, or
Terminal failed, with that marker. Reopen is focused first and sends the same
`panel.restore-terminal` as Retry: a new shell starts in that folder below the terminal's earlier
output, and a folder that is gone shows "Couldn't find the folder." and adds Start in home folder
between Reopen and Close, as the unavailable directory's placeholder offers it. The Client keeps
that button until the terminal starts. While the focused Panel shows such a terminal, the global
Actions menu lists Reopen terminal, which does the same. A GUI window has no global action list;
its page's buttons take the keyboard.

## Executable names

Creation commands accept `--exec <path|name>` with literal repeated `--arg` values. Syntax is validated before routing; only the final CLI process resolves a single filename on its own `PATH`, before configuration, discovery or mutation. Absolute executable paths retain their existing meaning. Relative paths, separators in names, shell expansion and implicit current-directory search are rejected. A missing program fails before any creation request. Launch Profiles still store absolute paths.

Lookup uses the first executable in at most 256 absolute UTF-8 directory entries of a PATH bounded to 1 MiB. Empty, relative and control-containing entries are skipped. Windows tries `.exe` then `.com` for extensionless names and accepts those extensions explicitly; it does not use `PATHEXT` or script associations. Unix requires an executable regular file. Arguments are never evaluated by a shell. The final path and arguments are revalidated against the launch contract before submission.

Creation receipts always include nullable `resolvedLaunch`: `orchbee.creation.result`, `orchbee.workspace.creation`, `orchbee.panel.terminal-create`, and `orchbee.mutation.result` all use version 1. Named-program resolution fills `exec` and `args`; otherwise this member is null. Text reports the resolved program. Resolution is an input fact, not proof of process startup; original submission, failure and cleanup observations remain authoritative.

For example, `orchbee tab create --exec pwsh --arg -NoExit --arg -Command --arg "npm run dev"`
resolves PowerShell once and passes the command as one literal argument.
