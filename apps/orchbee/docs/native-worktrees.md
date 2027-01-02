# Native Worktree launch

## Interaction and scope

A worktree is one answer to where a new Workspace's changes go, so the [rows that start
work](native-action-menus.md#interaction) offer it beside New Workspace, which shares a folder. One
feature is one Workspace, also when it touches several repositories: their worktrees then lie in one
folder, on one branch.

New Branch (Worktree)… and `Ctrl+b Shift+W` open the New Branch form. Nothing is
created until its Create or Enter; Esc or Cancel creates nothing, and no draft submits on its first
draw. Open Existing Branch ▸ and `Ctrl+b Shift+O` list the branches there are. Choosing one is the
whole decision, so no form follows: the first complete draw of the surface that reports it sends the
operation, and a surface that was blocked or closed before that sends nothing. The keys
`[keys].new_worktree` and `open_worktree` use the existing binding registry. `Ctrl+b Shift+W` starts
from a settled Workspace view, whatever its focused Panel shows: beside an ended terminal, a file or
a page, the Workspace is still the source. Without a settled view, such as while the Client starts,
it starts nothing and the status line says the Workspace is not ready; while another local operation
owns the structure, it says the Client is busy. Both keys reopen a retained result first.

One name serves for the branch, the folder and the Workspace, so that a person meets one spelling
everywhere. An empty field takes the name that it proposes, `new-branch` or the first numbered one
that no repository in reach has, because a generated identity says nothing about the work. Renaming
the Workspace later does not rename the branch or move files.

New Worktree in the [Start Agent picker](start-agent-picker.md) opens the same form for one create
under the same refusals, with the picker left open beneath it, and proposes `agent/<provider id>`.
Cancelling before submission returns to the picker with its query, cursor and place. The submitted
create carries the provider's catalog id as `agentStart`, which the Server hands to the new
Workspace's first shell; the retained operation keeps it in memory only, for exact replay
correlation and Resume, and no record on disk stores it. A failed create shows the form's own
failure and starts nothing. An Agent starts in a Workspace made for it, so a branch that is checked
out already is an error there, where the same name without an Agent opens that branch.

What is in reach, what a row does and which worktrees belong together are not this Client's to
decide: the Server surveys the repositories, and `branch_choices`, `workspace_worktrees` and
`worktrees_share_folder` in the protocol crate read that survey for every Client. Where the
worktrees share a folder, one create names all of its repositories and the Server makes all of them
or none, so the form can come back with what was typed. Which repositories were ticked last is kept
only while this Client runs. A Server whose handshake answer lacks `worktree-sets` gets neither that
survey nor a field that names several repositories: the list then holds the checkouts of its
one-repository listing, the form is the one of a single repository, and no row offers what such a
Server cannot do.

The Server places the files by the [Worktree location](windows-worktrees.md#repository-defaults),
and the form sends a path only where the new worktrees join others in a folder that is there. It
shows where the files go, by the repository's own `path` in the settings snapshot or else
`worktreesPath` in the Session's applied configuration snapshot, or an error when the rule gives
this repository no folder, which does not block Create. That line is no field: for another place
once, use CLI `--path` or the location in the window's form. The Client never reads `config.toml`,
and before the first snapshot is applied it shows no location. A Server whose handshake answer lacks
`worktrees-path`, such as 0.1.0-beta.31, publishes the folder `worktreesDirectory` instead: the form
shows no location, and a create sends the path under that folder that release's Clients sent, or
none where the folder is null. A worktree-backed Workspace is a peer of ordinary Workspaces.
Creating from an ungrouped source Workspace atomically creates a Project containing source and new
Workspace; a grouped source uses its current Project at the authoritative commit. An existing linked
source creates another peer. Opening a checkout reuses the one Workspace standing there, the one
whose location line shows it, instead of duplicating it. A Workspace stands where the Server last
followed its first terminal, or in its primary directory while nothing was followed away from it,
compared by exact checkout path: a Workspace created in the checkout that moved elsewhere is not
picked, one that moved in is, and one in a subdirectory of the checkout is not. With nothing
standing there, Open starts a new Workspace. A reused ungrouped Workspace lands where a new one
would: the requested Project, the source's Project, or a new Project the two found together; a
Directory source without a Project leaves it ungrouped. A reused Workspace that already has a
Project stays in it. Several Workspaces standing at one checkout remain an explicit failure.

If the first complete shell cannot fit, that opening attempt is refused with a localized notice and
retains no hidden owner. A shell that has already completed one draw instead suspends in place,
preserving its operation, token, stage, fields and caret. Hidden edit, selection, wheel and submit
input is consumed without mutation; `Esc` remains the local recovery route. A later complete draw
resumes the same surface incarnation. Mere absence from a covered frame only revokes its current
draw proof. If the accepted operation completes while that proof is absent, its result is retained
without automatic terminal entry; uncovering the surface does not replay entry.

After submission, `[x]`, Esc and Close close the dialog without cancelling Server work, and the
result returns as a status notice. W or O reopens the retained operation. The operation ID and known
checkout/Workspace facts survive failed reads and entry failure. Unknown Start is never replayed.
Resume, deletion, trust override and rollback are never implicit. After successful entry completes,
a hidden, correlated Opened result with retained focus eligibility may yield to a new explicit
operation. It shows no status notice, since the opened Workspace reports it, and it is transient:
once the notice lifetime ends, that hidden result returns the launcher to Idle, which is the state
such a replacement would have produced. Both ordinary and addressed routes require no remaining
entry owner. Addressed replacement validates the current exact source, the chosen branch and the
next token before discarding the old receipt; refusal preserves that receipt and its reopen/read
recovery. A new draft starts without old draw/input authority and requires its own complete draw
before Start. Visible, pending, uncertain, failed or focus-retired results retain their recovery
owner instead of silently becoming Idle. [Workspace Close](native-workspace-close.md) and checkout
deletion are separate intents.

Geometry suspension or a refused reopen revokes automatic terminal-entry focus but never cancels an
accepted Start or observation. Its completion remains bound to the original operation ID and may
update retained facts in the background; it cannot reopen the shell, submit another Start or force
focus. Reopening after a refused attempt creates a new presentation attempt for that retained
operation, and a successful draw restores its newest operation status.

`[x]`, Esc and Cancel share the current stage's cancellation, but Esc and Cancel first give up a
field that opened inside the form, the folder of another repository or the base of a listed one, so
that a second thought about it does not cost the rest of the form. An invalid field disables Create,
shows its error as soon as it is edited, and Enter moves to the first invalid field. A valid base
other than the one the repository takes by itself brings the box “Set as default for this
repository” below it, while the Session's settings name the repositories and take changes;
[Repository defaults](windows-worktrees.md#repository-defaults) says what it keeps. A running
operation keeps its primary in place, disabled, reads its own status, and offers only Close; a
settled result offers Close plus an explicit way on: Open It where the branch turned out to be
checked out in another folder, and recovery for eligible Remove failures. These never replay Start
or cancel accepted Server work.

## Safe removal

A Workspace's menu ends with **Close and Remove Worktree…**, under Close Workspace… (shown as
Close), where `workspace_worktrees` finds worktrees in that Workspace's own folder: the folder is a
linked, non-bare checkout itself, or it holds those of several repositories. Project and creation
menus do not infer a removal target. That proof compares spellings without touching the filesystem
under `same_directory_spelling`, the spelling rule the Server's checkout association also starts
from; on Windows the Server's standing check also accepts an 8.3 short spelling of the same existing
folder ([native location labels](native-location-labels.md#automatic-workspace-names)). POSIX-rooted
paths match byte for byte, because a Linux or macOS volume may be case sensitive; on Windows drive
paths only separators, trailing separators and ASCII case (including the drive letter) may differ. A
`\\?\` verbatim prefix, dot component, doubled separator, non-ASCII case difference or parent/child
path never matches, so an uncertain spelling hides the action rather than addressing another
directory. The destructive action has no default shortcut and never falls back to the selected
Client's cwd. The confirmation names the Workspace, the affected terminal count and each worktree
with its full path. It reuses the existing Worktree modal, action controls, draw authority and
capture owner. A Session whose answer lists `worktree-branch-removal` is asked at once what the
removal would discard, one worktree after another and over the Workbench port rather than the
Worktree lane; while it reads, a pending row says so and the keys rest on Cancel. Each answer adds a
warning naming the uncommitted files that go with its worktree, and, for a branch Git lets it
delete, an **Also delete branch** box of its own with a line saying whether the branch is merged
into its target or how many commits only it holds, since the repositories of one feature are seldom
merged together. A box starts ticked only for a merged branch. A branch the question does not offer,
and every branch while the Session cannot say, is named as kept. Answers that are all in within 400
ms of opening place the keys on Remove when nothing would be lost and on Cancel otherwise; a later
answer never moves them. Unmodified Enter acts on the control holding the keys, and only Remove
holding them shows its `Enter` key; the Remove button submits once; Esc, `[x]` or Cancel before
submission changes nothing. If the complete confirmation cannot fit, no removal is submitted.

Windows keeps a process's working directory in use, and the checkout is deleted only after the
Server has closed its Workspace. On Windows, confirming therefore first checks whether the TUI
itself stands in the checkout or below it, under the same spelling rule. If it does, nothing is
submitted, and the surface names the cause and the remedy: quit Orchbee, leave the folder in the
shell that started it, then remove the Worktree from elsewhere. Server, Worker and Host start in a
neutral directory rather than the activating Client's, so Orchbee's background processes never hold
a checkout. A POSIX directory can be removed while a process stands in it, so the check is
Windows-only.

Remove submits `projectId: null` and `trustRepository: false` through the existing Server operation,
with `force` only when the confirmation named the uncommitted files it discards and `deleteBranch`
only for a ticked box, carrying the tip the answer named. Where the Workspace's folder holds the
worktrees, it submits them as `members` instead, each with its own `deleteBranch`, and never the
single field; the Server removes the folder with the last of them unless something else is in it,
which the result then says. Addressed Workspace, directory, terminal scope, Worker and checkout
facts are revalidated before Start. The Server retains dirty/untracked-file, main/bare-checkout and
other Workspace-association guards, terminal disposal, publication hold, deletion and shell
recovery. Successful removal closes the Workspace and keeps the branch unless the box asked to
delete it; the result then says whether the branch was deleted, kept because it moved, kept because
Git refused, or is in an unknown state, and the status line repeats any of the last three. If Git
refuses a removal for uncommitted changes before anything closed while the confirmation is still
shown, it asks again with the files named and keys on Cancel, and its **Remove Anyway** starts a new
forced removal; a refusal that arrives after the confirmation was closed keeps its receipt and
Resume. Ordinary Workspace Close keeps its existing independent meaning and never deletes a
checkout. This native TUI addition uses the same domain operation as the CLI, and so does the Web
and Desktop window's Remove Worktree…, under the same offer proof but without the Windows check for
a Client standing in the checkout.

The TUI does not hide the removed Workspace's rows when the removal's internal Workspace close is accepted.
Pending removal progress publishes no canonical change, and a held failure can follow that acceptance, so
the optimistic overlay in [Accepted close leaves navigation](native-workspace-close.md#accepted-close-leaves-navigation)
is staged for Remove Worktree until the removal status exposes an accepted-close stage.

The surface shows readable failure reasons and retained Workspace/shell-restoration facts. Each
reason names its cause, such as a folder Git does not know as the worktree, the file a program keeps
open, with the program's name where the system says it, or a failed Git step, instead of presenting
every Git-stage failure as a refusal. A failure whose Workspace Close is still held says to close
the Workspace from its menu in the sidebar, which releases that hold without Git. For a known
resumable failure, the receipt's **Close and Remove Worktree…** row, worded as the ordinary removal
row, opens a new confirmation for the original target; cancelling it restores the failure receipt. A
removal that stopped partway through several worktrees is surveyed again first, so that this
confirmation names only what is left. Confirming sends one Resume with the original operation ID and
exact failed attempt, followed only by reads. No ID transcription is needed. A new draw is required
before that confirmation can act. Attempt exhaustion, unknown results and nonresumable failures
never offer this row. A lost Resume handoff retains the receipt and fences old attempts; it never
sends another Start or automatically retries Resume.

Pending progress publishes no canonical change, so each Pending reply schedules another read after
250 ms and then every 500 ms, for as long as the operation runs; a change notification can read
sooner. A create over several repositories takes seconds, and a longer pause would keep the person
waiting for a Workspace that is there. The outcome counts as unknown only after 120 seconds without
any answer. While files are checked out or deleted, the dialog's status row says how far that has
come. Once the dialog is closed, the status line goes on saying so, and then states a failure or an
unknown outcome until the dialog is opened again or the notice is dismissed with Esc after the
prefix. Closing running observation or a resumable/unknown result never cancels it; W, O or another
addressed removal entry reopens that retained task. **Stop Tracking** (`x`) on such a result opens
its own confirmation, which also needs a new draw. Confirming forgets only this Client's receipt: it
never cancels or rolls back Server work, and `orchbee operation status` still reads the operation.
Once the target Workspace is absent from the canonical snapshot, Close, W, O and addressed entries
discard a settled removal result instead of reopening it. Completion and shell recovery request the
existing canonical publication refresh. They never reopen the surface or select another Workspace.
After the removed current Workspace disappears, the ordinary membership owner chooses the surviving
navigation context. Closing a completed result releases its local receipt; the Server's existing
retention limit is unchanged.

## What a closed Workspace left

Close asks nothing about files and deletes none, and once the Workspace is gone no row shows its
worktrees any more. After the person's own Close of one Workspace has completed, the Client
therefore reads that Workspace's own folder once, and where worktrees lie there the status line
offers **Reopen** and **Delete…**. Nothing is offered after Close Project, a Close of another Client
or a removal, for a main checkout, for a folder on another machine, or for one that another
Workspace has. The offer stays for 12 s, counted only while the person has it in front of them, and
goes as soon as another Workspace closes or anything opens the folder.

Reopen makes a Workspace at the folder in the same Project. Delete… asks the removal question
without terminals and submits `delete` with the folder, because no Workspace names it any more; the
Server refuses it while a Workspace has the folder or one of the worktrees. A question that was
turned down and a deletion that failed read the folder again, and the offer returns with what is
left. A Resume, as a removal has, would repeat a request that names what is gone by then.

The window Client offers the same by the same rules. Neither asks before Close instead: every Close
would pay for a question that matters only for the ones with worktrees.

## Model and ownership

| Record       | Contract                                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inputs       | Exact origin context/member, primary directory, Server current directory, canonical snapshot, bounded Git survey, geometry and configuration              |
| Data         | Opening token, immutable target/Start plan, retained operation ID, fenced attempt and known checkout/Workspace result; local focus permission is separate |
| Outputs      | Read-only preparation, one Worktree Start, explicitly confirmed Resume, bounded reads and optional exact terminal entry                                   |
| Shared owner | Server coordinates Git facts, current Project membership, Workspace launch/removal and retained operation status                                          |
| Client owner | The initiating Client owns capture, observation and revocable entry permission                                                                            |

The app-private lane uses its own authenticated Workbench Client and a wakeable bounded worker. It
never holds the UI lock during IPC. Shutdown stops admission, wakes I/O and joins its thread.
Surveys and the facts of a removal go over the Workbench port, so that neither waits behind an
operation on the lane; only a Server without `worktree-sets` is listed on it. Slow Git work remains
Server-owned and does not occupy the ordinary terminal Viewer FIFO. No preparation attaches, borrows
or releases a Viewer: the Server samples the terminal itself.

`Ctrl+b Shift+W` starts where the terminal the focused Panel shows stands, a displayed child
terminal included, so a person who changed directory there gets that repository, ahead of those
around the Workspace. It asks the Server's `workbench.current-directory` with that Panel and
Presentation; without a focused Panel it asks for the Workspace, whose first terminal answers, as a
sidebar row does. It resolves the answer as the Web and Desktop Clients resolve theirs. An answer
other than the Workspace's own directory (compared by `same_directory_spelling`), or any answer for
a Workspace without one, is the `workspace-directory` source; an answer naming that directory is the
`workspace` source. When the Server gives no answer, only a Workspace with its own directory has a
source, the `workspace` source; a Workspace without one reports the source unavailable, as the GUI
offers it nothing. `Ctrl+b Shift+O` lists what is around the Workspace whatever its Panels show, as
its row and the other Clients do. Nothing uses the `Directory` source, so a worktree created from an
ungrouped Workspace without a directory lands in a new Project with it, as in the GUI.

Configured destinations use one pure policy shared with CLI; unconfigured destinations remain
Worker-owned. The TUI reads admitted settings at preparation. The Server and its Worker own where
worktrees are, so the receipt of a create or an open is canonical and compared with no path that was
asked for. It names a checkout in Git's spelling, which may differ from a Workspace directory taken
from a launch directory, so a Remove receipt matches the confirmed Workspace directory under
`same_directory_spelling`.

Project labels and grouping are metadata, not physical repository identity. Source revalidation
uses stable Workspace/context/directory/Worker identity and the exact terminal binding.
A regroup during Git preparation does not invalidate that source. At attachment, Server resolves
the source's current group under the Session gate and commits a new group, source membership,
new Workspace and first terminal structure together when needed. Closing the source refuses
attachment without resurrecting it; already known Git effects remain in the partial result.
There is no preliminary Client-owned Default Project creation or empty Project left by that step.

Rows derive an addressed source through `AddressedWorktreeSource`. A Workspace uses its first
canonical Tab's first leaf primary/root process, independent of focused Tabs, leaves or child
Agents. A Project starts from the current Workspace where that is in it, else from the first in its
canonical display order, and an empty Project has no source. A Project has no canonical directory
and may contain unrelated repositories: the survey names them all, those of the source itself first,
while the listing of a Server without `worktree-sets` knows the source's repository alone.

That listing runs Git where the Server's `workbench.current-directory` answer for the Workspace says
its first terminal stands. The Server samples that terminal on demand, preferring the directory a
shell reports over its process cwd, and answers the Workspace's canonical primary directory when it
has nothing to sample. An addressed Workspace whose read is refused keeps its canonical primary
directory. An answer that names the canonical primary directory on the same Worker (compared by
`same_directory_spelling`) is the `workspace` source; any other is `workspace-directory`, which runs
Git there while the Workspace stays the grouping owner. Every Start, also one from a Project's menu,
keeps required-nullable `projectId: null`, and the existing Server Alongside owner resolves the
source Workspace's grouping, so an ungrouped Workspace and the worktree it creates or opens land in
one new Project, wherever its first terminal stands. A Client must not copy the Project onto a Start
with a Workspace source, which the strict wire contract rejects. Remove addresses the Workspace's
own folder, wherever its first terminal stands.

These pre-submit choices freeze the addressed Workspace with its Project and directory, its Context
and its first primary binding. Removal, regrouping, rebind or another directory retires them;
unrelated canonical writes do not become source drift. What a followed directory change does to an
open menu is told with the [menus](native-action-menus.md#interaction). A launch form already open
reports the source change at Start.

The listing of a Server without `worktree-sets` uses the existing background Worktree lane's own
authenticated Session: it reads the Server's answer after a scope snapshot and checks the scope
again after Git. It attaches no Viewer and never borrows the interactive Viewer or its controller.
Every failure path retires that auxiliary Session within the original bounded budget and cleanup
reserve. Discovery and creation must revalidate the addressed proof. A direct Cargo run needs the
Server and Worker built first.

## Entry and failure

| Transition                           | Guard and result                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Hidden → prepare                     | Capture current semantic origin; read source and survey without mutation                        |
| Prepared Create → Start              | The drawn form's own Create or Enter authorizes one plan; a blank name takes its proposal       |
| Picker Create → Start                | The same form, proposing `agent/<provider>`; the plan carries the catalog id                    |
| Listed branch → Start                | Exact source and Session; the first complete draw of its surface sends that one plan            |
| Cancel preparation                   | Drop unsubmitted intent; late discovery cannot start an operation                               |
| Start → observe                      | Retain one operation identity before fallible result consumption; uncertainty permits only Read |
| Pending → Read                       | One bounded request at a time, re-read after 250 ms, then every 500 ms; output continues        |
| Opened → navigate                    | Prove existing reuse or first-terminal start, exact fresh membership and unchanged origin       |
| Navigate → Ready                     | Existing cleanup, attach, control, geometry and first-frame sequence                            |
| Newer input, hide or source change   | Revoke entry permission permanently for this operation; retain facts                            |
| Failed/unknown terminal or lost read | Preserve checkout/Workspace evidence; never recreate or compensate                              |

Preparation judges the source by the origin's own facts: its Context member, maximized state,
geometry and primary pane. A commit elsewhere in the Workbench advances only the revision and leaves
the source current. Entry waits for an in-flight publication refresh and then rechecks the origin.
Missing membership allows at most one extra read-only refresh within the original entry deadline.
For an accepted operation, an admitted surface that becomes unpresentable is suspended, while a
first blocked reopen is refused; both withdraw automatic entry while retaining the operation and
receipt. An Opened result without current presentation proof reports that the Workspace is ready and
directs the user to select it in the existing navigator; uncovering never replays automatic entry.
Directory comparison uses the Server association policy without inventing filesystem identity; which
Workspace opened is the receipt's to say. Where nothing in reach is a repository that Git trusts,
the surface says so; other failures of the read keep the generic notice. The surface and status line
say the repository is being read only while the source and survey are read; a drawn form states no
Worktree notice until a refusal or result.

The receipt snapshot fixes the target's first Tab, Panel, primary Presentation, terminal binding
and directory ID. Every accepted source refresh must still prove them. The context-selection
snapshot is checked before old Viewer cleanup or installing selection; legal Tab reordering
resolves the same member. A peer deletion or replacement refuses entry and preserves the current
terminal. Exact primary presentation takes precedence over remembered child terminals.
The guard applies only to its admitted refresh generation and never changes unrelated navigation.

Canonical commit and Client entry are separate outcomes. A post-commit read, attachment or draw
failure does not undo Git, remove a Workspace or resend Start. Other Clients keep their focus.
Use `orchbee operation status <id> --format json` while Server retains the operation; Server restart
has the [existing retention limit](windows-worktrees.md#retained-continuation).

## Correctness and verification

Run `cargo test --locked -p orchbee --all-targets --all-features` and the applicable root gate. This
workflow has no separate TLA model. Shared ownership and commit protocols retain their registered
models.

On Windows, native Worktree forms render checkout paths with backslash separators; macOS shows the reported POSIX path unchanged. This is a display projection only; selection and operations retain the exact canonical path.
