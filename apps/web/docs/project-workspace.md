# Project and Workspace Model

The Server holds every Project, Workspace, Directory, and terminal. `projectServerSnapshot` mirrors each publication into the model below, every structural change goes to the Server through `WorkbenchAuthority`, and this Client changes only its own view. Desktop supplies the local Folder picker.

## Status and scope

Workbench owns the read model of independently usable Workspaces and optional Project organization, client-local selection and disclosure, and terminal-context composition. Structure, filesystem and Git effects, PTY ownership, persistence, and commit ordering belong to the Server. The publication and Client View contracts are in [publication-and-client-view.md](publication-and-client-view.md).

## Problem

A person can create a Workspace immediately, then organize it later. A Project is an optional named group, with ordinary and Worktree-backed Workspaces as peers. Changing organization must not change execution, a Workspace's identity or directory, or any client's selection.

## Inputs and validation

| Input                              | Contract                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| Workspace and terminal-context IDs | Server identities independent of group membership; missing identities reject |
| Project ID                         | Nullable Workspace membership; a non-null ID must resolve                    |
| Directory                          | The Server's identity and path for the Workspace's directory, or none        |
| Display name                       | The Server's label; duplicate names are allowed                              |

## Data

```text
ProjectWorkspaceState
├── activeLocation: no-workspace | workspace(WorkspaceId)
├── expandedProjectIds, recentsExpanded
├── sidebarScope: all | project(ProjectId) | recents (what the sidebar lists)
├── projects[]: { id, name } (ordered optional groups)
└── workspaces[] (ordered)
    └── { id, name, projectId: nullable, directory: { id, path } | null, terminalContextId }
```

`Directory` is the domain term; product copy uses Folder. A Workspace records at most one Directory, where its new terminals start; a Workspace without one starts no Tab. As in the TUI, the no-Workspace location holds no terminal context, and this Client is there only while no Workspace exists.

Projects neither define repository identity nor own terminal structure. One Project can contain several repositories; one repository can appear in several Projects. Each Workspace owns one independent terminal context containing Tabs, Panels and presentations.

## Invariants

- Project and Workspace IDs are unique in their respective collections.
- A Workspace's Directory is independent of its nullable Project membership.
- Every Workspace names exactly one terminal context, and every terminal context belongs to exactly one Workspace.
- Active location names only a Workspace, never its Project, or names no Workspace while none exists. A publication keeps this Client's view, so moving, ungrouping, and dissolving preserve selection in every Client.
- A publication that leaves a terminal context unchanged keeps that context's Tab and Panel objects, focus, child selection, and zoom.
- Names are not identity. Rejected and unchanged transitions preserve the complete input state.

## Outputs

`transitionProjectWorkspace` applies only this Client's events and returns state, `applied`/`unchanged`/`rejected`, and a named rejection. It performs no React, DOM, storage, process, filesystem, Git, clock or network effect. `WorkbenchProjectWorkspaceRuntime.applyPublishedWorkbench` replaces the shared part with each publication and publishes synchronously.

New Workspace asks the authority for a Workspace beside the one it [starts from](#starting-work), in that one's Project; the [Web README](../README.md#server-client-path) gives its name and directory rules. It requires no Project or form and never starts an Agent automatically. Existing terminals keep their current and launch CWD when grouping changes.

### Projected terminal metadata and Tab titles

The application forwards one complete committed terminal metadata observation with the trusted
hostname of the machine that owns the terminal. Workbench normalizes the natural OSC 0/2 title by
trimming outer whitespace and then removing NUL characters. `null` clears the natural title. The
durable fallback title and optional durable custom Tab title remain separate. Display resolution is
custom title, then the title of the conversation the focused terminal's Agent holds, then a new
conversation's name, then the focused terminal's latest natural title, then fallback. The Server
holds the custom title; setting one trims it, and blank input asks for nothing. A later natural
title remains hidden beneath the custom title.

An OSC 7 current-directory value is accepted only as
`file://<host>/<percent-encoded-absolute-path>` when `<host>` matches the trusted terminal-machine
hostname under ASCII case-insensitive comparison. Empty hosts, `localhost`, other hosts, non-file
schemes, malformed percent escapes, and non-UTF-8 decoded bytes are ignored. Accepted paths are
percent-decoded before replacing `currentCwd`; an ignored value preserves the prior current CWD,
while a reported `null` clears it.

Projected metadata supplies no trusted command-execution or SSH state, so the policy does not
suppress title or CWD updates on that basis.

## Decisions and transitions

| Event                       | Guard                  | Result                                                              |
| --------------------------- | ---------------------- | ------------------------------------------------------------------- |
| `workspace-activated`       | Workspace exists       | Select it and disclose its Project or Recents                       |
| `project-expansion-toggled` | Project exists         | Fold or unfold that Project                                         |
| `recents-expansion-toggled` | None                   | Fold or unfold Recents                                              |
| `scope-chosen`              | A named Project exists | List every Workspace, that Project alone, or the Workspaces in none |

New Workspace, move, ungroup, new Project and move, dissolve, rename, reorder, close, and Worktree commands go to the authority in Workbench's own event vocabulary, as [Workbench](workbench.md#scope) describes, and settle once a publication carries them.

Close Workspace is a destructive Action with the shared confirmation dialog. Ungroup, which dissolves a Project, is a grouping operation without a destructive confirmation. Neither deletes or relocates a checkout.

## Project Folder acquisition

Open Folder… among [the rows that start work](#starting-work) asks for a folder, and `folderOpening` says what becomes of it. New Project… in [the list's own menu](#project-navigation-action-menus) makes a folder, where the host supplies the creation capability; New Project (`workbench.project.new`) in Search offers both. The workflow belongs to the window, so it runs while the sidebar is hidden. As in the TUI, New Project… also sits in a Workspace's Move to Project submenu. Native Desktop selection picks one folder without changing disk state, and the Server decides whether it can hold a Workspace; a composition without that capability asks for one path instead and does not validate it. Folder-derived group names use the final path segment, falling back to the trimmed path for a root.

Rename asks for a Project's or Workspace's name in one field that the Dialog's title labels, prefilled with the current name. The name is kept exactly as typed, as the protocol and the TUI keep it: a name that is blank by Unicode White_Space or longer than 512 characters is refused on submit or blur with a localized reason. Renaming a Workspace keeps the directory it records. New Project… in a Workspace's Move to Project submenu asks the same way for the new Project's name, prefilled with the Workspace's, and commits the Project and that Workspace's membership together. A Dialog whose Project or Workspace leaves closes with it. A Project gains a folder only through a Workspace that records it.

One mounted Workbench permits one native selection, which creates a Project or a Workspace in an existing Project.

The Server, not this Client, decides whether a named folder can hold a new Workspace; the Client never probes the path, since the Worker may be on another machine. When the Server refuses the folder of a new Project or of a Workspace at a folder, the refusal carries the Worker's cause as a command-unavailable reason: `directory-missing`, `not-a-directory` or `directory-inaccessible`, or `directory-unavailable` when it names none. As in the TUI, a path typed in the folder path form reopens that form, with its title, target and typed text, and the help row below the field names the cause in the TUI's words: the folder does not exist, the path is not a folder, the folder cannot be accessed, or the folder cannot be used. The reason shows while the field still holds the refused text and does not block submitting it again, so a folder created meanwhile can be retried. The form stays closed when another creation surface opened meanwhile or a later submission superseded it. A folder that came from Desktop's native picker or a New Folder has no field, so the status line names the cause with the folder until a key or pointer press; the form's reopening withdraws that notice. A creation that names no folder, such as New Workspace or a recorded folder, keeps the not-applied notice, as the TUI does. Cancellation, unmount, port retirement and replacement revoke the request.

New Folder selects a parent then explicitly submits one child name. Filesystem success and product success remain separate. The retained creation receipt identifies Workspace, Directory, path, context and first presentation; its nullable Project is informational and regrouping does not invalidate it. The workflow awaits canonical publication and exact route acceptance before acknowledgement. A created Folder survives failed or uncertain opening, with path-based Open Folder recovery; unknown effects never trigger another mkdir. Main's lifecycle and filesystem rules are owned by [project-folder-acquisition.md](../../../apps/desktop/docs/project-folder-acquisition.md).

## Starting work

There is one act, a new Workspace, and a worktree is one answer to where its changes go. The menus therefore ask for the task in words a person has before they know Orchbee, and name the worktree only in brackets:

| Row                                       | Starts from its source                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| New Branch with Its Own Files (Worktree)… | [The form](#a-new-branch), then a Workspace on the new branch's files                     |
| Open Existing Branch ▸                    | [A branch](#a-branch-that-exists): its Workspace, its files on disk, or files made for it |
| Another Workspace in the Same Folder      | At once; a Project that stands in several folders lists them                              |
| Open Folder…                              | [A folder](#a-folder) from the host's folder picker, or the path form without one         |

New Workspace ▸ and Worktrees ▸ stood side by side before. They made a person choose between two nouns first, and the rail's `+` did one of the two without saying which, so people read it as the way to add a Project.

- `useStartWorkMenus` builds the rows for every menu, so their names, order and effect never differ. The rail's `+`, a Project's `+` and both their menus hold the four; a Workspace's menu leaves out Open Folder…, which has nothing to do with that Workspace.
- The source is the Workspace a menu belongs to. For a Project it is the active Workspace where it is in the Project, else the first; for the `+`, the list and the key the active one, except where [the listed Project](#the-listed-project) does not hold it: then the first there. What is made lands in the source's Project, so it shows in the list the person looks at; only [a folder](#a-folder) opened from the `+`, the list or the empty window does not.
- `Ctrl+Shift+N` stays immediate and equals Another Workspace in the Same Folder, whose row shows the key where both start from the same Workspace.
- Without any Workspace the rows are Open Folder…, New Project… and New Terminal, and each says under its name what a click leads to: a terminal, in the folder one chooses, in a new one, or at once. Their names alone told that to nobody who had no Workspace to look at. The note names the first thing that is asked too, as the system's folder dialog comes before the new folder's name. The empty window shows the same rows, since nothing else there says what to do.
- New Terminal shows its own key there. Without a Workspace that key, like `Ctrl+Shift+N`, makes one around the terminal.
- The two rows about branches show only where Git is known before the menu paints, so that a Workspace outside Git never shows them, not even while its first read runs, and no row moves under the pointer. The pointer or keyboard focus coming to what opens the menu reads Git ahead; an opened menu shows the last answer that still speaks for the source until the new one is there.
- A Workspace's own menu goes by the folder its row shows. One that stands outside Git, as after its terminal went to another folder, has neither these two rows nor View Changes and Open Git Graph, also where others of its Project stand in repositories: they would speak of files that are not its own. The `+` and the Project's menu reach those repositories all the same, because what they make belongs to the Project. A folder that holds repositories right below it counts as in Git, as Source Control shows them there.

### A folder

A folder that a Workspace stands in already is gone to, the active Workspace first. A second row, or a second Project, of the same name looked like a mistake, and Another Workspace in the Same Folder makes one on purpose.

Otherwise it opens in a Project of its own, named after it. People add what else they work on this way, so it does not belong to the Project they happen to stand in, where they would have to move it out again. A Project of that name that its last Workspace left empty takes it. A Project's own Open Folder… keeps to that Project, for both.

### A branch that exists

The list holds branches rather than checkouts, because a person remembers a branch and not whether its files are still on disk. Branches whose files are, without a Workspace, lead it: that is where the files of a closed Workspace are found again. A branch that several repositories have is one row, which opens them together. Which branches there are, their order and what choosing one does are one rule for every Client, `branchChoices`, with the corpus that [`schemas/workbench`](../../../schemas/workbench/README.md) pins it by.

### A new branch

The form asks for one thing, a name, which the branch, its folder and the Workspace all take. Left blank it takes the name the field shows, the first of `new-branch`, `new-branch-2`, … that no repository has; a generated `worktree/<hex>` told nobody what it was for. A name that exists opens that branch as it is, and the button then says Open, because typing the name of a branch means wanting it.

Work on one feature often needs several repositories, such as a front end and a back end. It is still one Workspace: one folder that holds a worktree of each of them, all on the same branch. One Workspace per repository, tied into a group, was turned down: it gives a person two rows for one task, and an Agent that stands in one sees half of it.

- Where the source reaches several repositories, each has a row with a box and the base its branch starts from. The repositories the source stands in are ticked at first, later those used last with one of them, which the [device keeps](workbench.md#use).
- Their worktrees stand together, also where only one of them is ticked, so that another can join later; `worktreesShareFolder` is the rule. A repository alone keeps the place that its [location rule](../../orchbee/docs/windows-worktrees.md#repository-defaults) gives it.
- The Session makes all of them or none, so a failure never leaves half a feature on disk. The form comes back with what was typed.
- Add a Repository… in a Workspace's menu is the same form without the name. Terminals stay as they are; the Workspace then stands for the folder.
- A base or a location typed there can be [kept for the repository](terminal-settings.md#repositories-with-worktree-settings-of-their-own), since that is when a person thinks of it.

Opening a branch or making its files can take Git minutes, so the form closes at once, and the sidebar shows the branch with its progress above the Projects.

### Closing and removing

Close never touches a worktree, and so it never asks. What it left is said afterwards on the status line, with Reopen and Delete… beside it, so that whoever wanted the files gone does not have to find them again, and whoever did not is told that nothing is lost:

- Only the person's own Close in this window offers it, for a Workspace whose folder is a worktree or holds several, on this computer. Nothing is offered for a main checkout, as its files were never the Workspace's, nor once anything opens that folder again.
- It goes by itself, as it only offers. It stands before an Agent's question and every other notice, since what the person did a moment ago comes first.
- Reopen starts a Workspace at the folder, in the Project the closed one was in and with the name a person gave it. The terminals that ran there are not brought back.
- Delete… asks the same question as below without the Workspace, which is gone. Where it is turned down or fails, the folder is read again and the line comes back with what is left.

Close and Remove Worktree… is one question, also for a Workspace with several: it names what closes, and for each worktree the uncommitted files that go and a box for its branch, ticked at first only when the branch is merged. Remove holds the keys only when the question opened knowing that nothing uncommitted is lost; otherwise Cancel does, and a later answer never moves them. When Git refuses for changes before anything closed, the same question comes back naming them. A removal that stopped halfway keeps its row in the Workspace's menu, as the one removal entry, and choosing it goes on with that removal, since a second one beside it is not proven safe.

## Sidebar groups

The sidebar groups Workspaces as the TUI does. Projects come first in their order, each heading its
Workspaces; the Workspaces outside any Project follow under a Workspaces heading (the Recents group in code), always last and absent
while it would be empty. The list has no heading of its own, and no group heading shows a member
count. A heading is never current, even folded around the active Workspace, although a sidebar focus
request lands on that heading while the active Workspace is hidden. Recents folds like a Project
through `recentsExpanded`, which this client's view keeps beside `expandedProjectIds` and opens by
default; it has no menu and is neither held nor a destination of a drag. Activating a Workspace, or creating one
here, opens its Project or Recents.

A host whose Session runs terminals on saved machines supplies `otherMachines`
(`WorkbenchOtherMachines`). Where remote nodes run, its `marks` name the machine of each Workspace
on another machine than this computer, and say whether that machine is disconnected: in any state
but online or connecting, or no longer saved once the saved machines were read. This computer's
Workspaces carry no mark. The [cards](#row-cards) of the Workspace and Agent rows name the machine, as
[machine marks](../../orchbee/docs/machines.md#machine-marks) set out, and Change machine stays in the
row's menu. The sidebar lists only the Session's own Workspaces: a saved
machine has no Session of its own to show, as releases up to 0.1.0-beta.26 merged in.

## Workspace locations

A host may supply a `WorkbenchWorkspaceLocationSource`: where each Workspace stands, keyed by
Workspace ID, as its folder, its Git branch, divergence and the lines its uncommitted changes add and
remove, null while unknown, and the name a moved row still holds.
The sidebar subscribes once per source while it is mounted, so a source that reads only while
watched stops when the sidebar goes. Workbench words these facts and decides nothing about them.

A Workspace row shows them in two lines, and a third while its Agents are folded
(see [Workspace Agent overview](#workspace-agent-overview)). The first line leads with a folder,
open while the Agent rows show; a Workspace on another machine leads with a globe in the folder's
color instead unless the person [hides the machine](#row-cards), or with a disconnect sign in the
warning role while that machine is disconnected, and under the pointer or focus a Workspace with
Agents shows its fold control there.
A Workspace's own [icon](#project-and-workspace-icons) leads in place of the folder and of the
globe, never of the disconnect sign.
The name follows. Hover, keyboard focus, or an open menu shows the row tools at the line's end, in
room kept for them, so the name never moves. The second line always shows, under the name: the
branch, otherwise the folder, `~` for home, also where the branch repeats the Workspace name. On
another machine that line ends with the [machine mark](../../orchbee/docs/machines.md#machine-marks),
unless the person hides it. While the Workspace's machine is disconnected, Disconnected in the
warning role stands in the mark's place, hidden or not, and the name and the lines below it dim, but
not the lead or that word. The row leaves the rest to its [card](#row-cards): the machine's whole
name, the whole folder and the counts of changed lines. The row's
accessible name includes the name, the machine, the branch or folder, the counts in words or the
disconnection, and the Agents. The current Workspace carries `aria-current="page"` and the current
surface: the list's one raised row, on the overlay surface with the hairline and shadow of what is
current.
While a source holds a moved row's earlier facts, their held name stands in for the Workspace name,
so the name, folder, and facts change together; the row menu keeps naming the Workspace itself.

## Row cards

A Workspace row, a main Agent row and a sub-Agent row have a card that says what the row leaves out,
so the list stays easy to scan. The sidebar has one card and one set of listeners for all its rows,
and `ListHover`, which a [tree's hovers](virtual-tree.md#row-hovers) use too, keeps its time. The card
shows once the pointer has rested on a row for 500 ms, on every platform; while one shows, the next
row's shows at once. It goes 200 ms after the pointer left the row, unless the pointer is on the card,
so a folder can be selected and copied. A pointer that moves toward the card keeps it past the rows it
crosses, so a card's controls can be reached from any row; once it turns away, or rests for 150 ms on
such a row, that row's card shows. The card stands beside the sidebar at the inline end, its top level
with the row's, inside the window; where the window has no room beside the sidebar, as in the mobile
layout, there is none. A press, a drag, a menu, a rename, a scroll and any key close it, and it does not
show while the row's menu or icon chooser is open or while the pointer is on one of the row's controls,
whose tooltip shows instead. A row with a card has no tooltip for text it cuts short; a Project heading,
which has no card, keeps its own.

A card leaves out every line whose value is absent or ordinary, such as this computer as the machine.
It never shows content of a conversation; its title is the only text of one.

- **An Agent's card** says the whole title, up to three lines; the state glyph with the state in words
  and how long it has lasted; the Agent's product with its mark; the folder; the machine; the
  confirmations Orchbee answers for the Agent; and on a main Agent row the states of its sub-Agents,
  most urgent first. The time is how long the Agent has worked or has waited for the person, or how long
  ago it finished or failed, in the largest whole unit from one minute on. Every language shows it as
  English shortens it, `12m`, `2h` and `3d`. An Agent at rest, one that is still opening, and one whose
  state the Server did not see begin, as an Agent that was already running when the Server started, show
  none. The folder is where the terminal's shell last said it is, since the Client is not told where an
  Agent started. A main terminal that runs no Agent has the card without the state and the product.
- **A Workspace's card** says the whole name with its Project's name under it; the folder; the machine;
  the branch with the commits to pull and to push, as the Git view's sync writes them; `+N`, lines the
  uncommitted changes add, and `−N`, lines they remove, each in its color for counted lines, which is
  quieter than a path's Git state; the states of its Agents, most urgent first; and the services its
  terminals run, by port, each as its address and the program that answers there. A disconnected
  machine's Workspace shows no changed lines and no services.

A folder is written with `~` for home and stays on one line; a long one is cut in its middle, so its
start and its last folder both show. The machine is named in its color.

A press on a service takes the card away, goes to that Workspace and [opens the page](workbench.md#links)
there, since the card is about it and not about the Workspace the window shows. The services are read
while such a card shows and from the moment the pointer comes to a row, so that a card shows whole
instead of growing under the pointer.

A line of a card ends with an eye where the person chooses whether the rows show its fact too, open
while they do and closed while they do not: in an Agent's card the time, the product and the machine,
which start closed, and in a Workspace's card the machine, which starts open. A press on one changes
every row of that kind at once and leaves the card open. The choice is one for the whole list and the
device, and touch and the keyboard, which have no card, make it under Show at Row End in
[the list's own menu](#project-navigation-action-menus).

A tile on the [rail](workbench.md#rail) shows the same card with the same timing: the Project's name,
or that the tile is the Workspaces' in none, how many Workspaces it has, and their Agents' states in
words, most urgent first.

## The listed Project

The sidebar lists every Workspace, or one group alone when the person chose its tile on the rail: a
Project, or the Workspaces in none, which have a tile while there are both a Project and one of them.
The list then keeps everything else it has. Its one heading has no fold control, as folding the only
group would leave nothing: the group shows unfolded whatever its fold state, and a Project is not
dragged and its heading shows `+` and `⋯` at all times, both Tab stops, since no arrow key reaches the
heading. Menus still name every Project.

The choice is this window's view, kept in `sidebarScope` beside `expandedProjectIds` and lost with
the window's page. The list always holds where the person is: when the window comes to another
Workspace, or its Workspace to another Project, a list that does not hold that Workspace becomes its
Project's, or that of the Workspaces in none. A Project that goes away leads back to every Workspace,
and so does the last Workspace outside one, or the last Project, while those in none are listed. A
person who lists another group than the shown Workspace's keeps that list until the window goes
somewhere else.

A new Workspace lands in the list that is shown, so the list stays on it: [what starts
work](#starting-work) without naming a place starts from the active Workspace where the list holds
it, else from the first there. That follows the choice while the sidebar hides as well, when the
rail still shows it.

## Project and Workspace icons

A Project or a Workspace can carry an icon of its own, so that what a person keeps for long is told
apart by more than its name. Change Icon… in the row's menu opens the chooser: typed characters, a
symbol, a generated shape, or the person's own picture, and a color that is any `#rrggbb`, typed or
picked, with no presets. Every change applies at once, so the chooser has no save and no reset, and
Random gives another color, symbol or shape by rule. An automatic or random color is neither bright
nor dull and keeps away from the hues of the Agent states, which stay the list's loudest colors.
Letters stand on a light tile of their color, so they do not read as part of the name beside them,
and show a shade of that color that reads on the tile in each theme; a symbol and a shape have
nothing behind them. An emoji is typed like any character and shows in its own colors.

Without a choice, a Workspace in a Project shows the letters of its name in a color of its own, two
letters or one wide character, since most Workspaces come and go and should not ask for an icon; a
Workspace outside a Project keeps the folder, which a chosen color alone colors; a Project shows no
icon beside its name, while its tile on the rail, which stands without the name, shows its letters by
the Workspace's rule. What a person chose always wins, and Reset Icon in the row's menu, there only once something
is chosen, returns to this.

The icon leads the Workspace wherever it is the subject of a row or a heading: the sidebar, Search
results, the Move to Project and Other Workspace menus, the narrow layout's Tab list, and the
headings of the Ports page and of a web page's services. Where a Workspace is only mentioned beside
something else, its name stays plain text.

The Session keeps the icons: its Server stores one choice for each Project and each Workspace and
publishes them to every Client, so two windows show the same icon at once, and a choice outlasts a
Server restart, stays with a Workspace that moves between Projects and goes with its Project or
Workspace. A window reads and changes them through the authority's optional `navigationIcons` port,
which the Server authority supplies where the Session's handshake lists `navigation-icons`; without
the port, as with an earlier Server, a window offers no chooser and draws every Workspace as before.
A choice shows at once and goes to the Session after it. One the Session does not keep returns to
what the Session keeps, and a notice says why: the image is too large, the Session keeps no more
images, or it keeps no icon of that kind. The TUI keeps its rows as they are and draws none.

## Project navigation action menus

A Project's right-side `+` button holds [the rows that start work](#starting-work), which lead its
menu too. Open Folder… uses the host's existing Folder picker, or the existing path form when no
picker is available, and opens what was chosen in the addressed Project.
While the focused Workspace runs on another [machine](../../orchbee/docs/machines.md) than this
computer, the new Workspace runs there too, so the path form opens in place of the picker, which
shows only this computer's folders: the field starts with the folder a new Workspace beside the
focused one opens in, the help row names the machine, and where a Server that lists
`current-directory-home` named that machine's home, says that `~` is that home and expands a
leading `~` under it in its spelling. A refused folder reopens the form for the same machine.
It never creates another Project. Cancellation creates nothing. Successful creation from a button,
context submenu or keyboard uses the same activation owner: reveal the destination group, select the
new Workspace and hand the keyboard to its terminal, unless a newer navigation intent superseded it.

Each Project row and Workspace row owns one ordered action-menu model. The row's ellipsis button
opens that model as an anchored Dropdown Menu; right-click or long press on the row opens the same
model as a pointer-positioned Context Menu. Both projections preserve item order, grouping, icons,
labels, destructive presentation, disabled state, and callbacks. They are render adapters, not
independent action definitions. A Project's tile on the [rail](workbench.md#rail) opens its Project's
model too, whatever the list shows or hides; the icon chooser then stands beside the tile.

The rest of the list, below its rows and between them, and the rail outside its Projects' tiles open
one menu, the list's own: the rows that start work, New Project… where the host can create a folder,
then Show at Row End ▸ with a check item for the time, the Agent type and, once the Session has
another machine, the Agents' machine and the Workspaces' machine, which leave the menu open; the
limits' check item where the rail has them; and Hide Sidebar or Show Sidebar. The list's empty
part takes no focus, so the keyboard opens this menu from the rail's mark.

Opening either menu does not activate a Workspace, toggle Project disclosure, or otherwise mutate
Project and Workspace state. Dismissal invokes no action. The product suppresses the native browser
context menu only where it opens its own: on a row, in the rest of the list and on the rail. Selecting
an entry through either projection invokes the same callback exactly once.

Row tools are hidden at rest. Hover, focus within the owning row, and an open menu reveal them
immediately; hidden controls receive no pointer input. They are never tab stops: the list is one tab
stop, as the TUI's sidebar is one focus region, and the keyboard reaches a row's menu from the row.

The list's keys follow the TUI. Tab enters at the current Workspace, else the heading folded around
it, else the first row. ↑ ↓ Home End move between headings, Workspaces, main Agent rows and sub-Agent rows; → unfolds a
row and then moves into it; ← folds it and then moves to its parent. Enter or Space folds a heading
and opens a Workspace or Agent, then hands the keyboard to its terminal, as a pointer click does.
Shift+N starts a Workspace, `/` opens Search and F1 opens the shortcut reference; Ctrl+↑ and Ctrl+↓, ⌘ on macOS, move
a Project or Workspace among its siblings, as a drag does; Esc returns to the terminal. F2 renames
the focused Project or Workspace, as F2 renames in a file list. The width changes only by dragging
the divider. The global New Workspace and shortcut-reference keys wait for shortcut catalog entries.

The row-local menu adapter uses the following decision model. It owns no Project, Workspace, or
menu state: stable object IDs remain with the existing callbacks, while shared menu primitives own
opening, traversal, dismissal, and focus handoff.
Captured trigger and pre-open focus references are scoped to the exact Project or stable Workspace
ID (`null` identifies the Project row), consumed by `finalFocus`, and released with the owner.
Unchanged pre-open focus is not a later handoff.

| Input or transition                                                                             | Result and invariant                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact `F2` from a focused Project or Workspace row control                                      | Open that row's Rename dialog, as its menu's Rename row does. The row advertises it through `aria-keyshortcuts`.                                                                                                                                                                         |
| Exact `Shift+F10` or unmodified `ContextMenu` from a focused Project or Workspace row control   | Focus and invoke that row's live, enabled, closed ellipsis trigger, opening its existing Dropdown Menu once, beside the row. The row advertises these keys through `aria-keyshortcuts`. A pointer opens the menu below its trigger.                                                      |
| Unexpected modifiers, composing or repeated input, a consumed event, or no live enabled trigger | No invocation and no event suppression. Terminal input has no row listener.                                                                                                                                                                                                              |
| A portaled menu `keydown` event bubbles through the React row                                   | Actual DOM containment rejects it; the open menu keeps keyboard ownership.                                                                                                                                                                                                               |
| A native Menu-key release synthesizes `contextmenu` after the Dropdown Menu opens               | Suppress only keyboard context events from the row or the exact open dropdown named by its live enabled ellipsis's `aria-controls`. Require that trigger to remain expanded; this also covers portaled autofocus targets. Keep pointer behavior and shared menu state unchanged.         |
| Right-click or long press on the row                                                            | Capture its explicit ellipsis for the Context Menu's existing `finalFocus` callback, retaining the same object target and action entries.                                                                                                                                                |
| Escape or outside dismissal                                                                     | The primitive closes the menu without invoking an action; Escape returns to the row's visible focus target (Workspace name or Project chevron), except that a menu the pointer opened and still holds returns to its trigger. Outside interaction keeps the primitive's focus policy.    |
| An action opens a dialog or removes its row                                                     | Return is rejected when the trigger disappears, a dialog owns focus, or another live control has taken focus. Outside, focus-out, and sibling-menu dismissal also suppress explicit return. The adapter schedules no late return and never substitutes a sibling object's action target. |

Capability-dependent entries and localized reasons remain the existing action model's
responsibility. This synchronous adapter introduces no async owner or additional TLA+ model.

Row menus take the TUI's compositions, which [native-action-menus.md](../../../apps/orchbee/docs/native-action-menus.md) owns; where the authority keeps [icons](#project-and-workspace-icons), Change Icon… follows Rename in both, as the graphical Client's own row. The folders under a Project's Another Workspace in the Same Folder ▸ are its Workspaces' current directories (the first terminal's, else the primary Directory) in navigation order, one per directory spelling on each machine as the TUI compares them. They show their folder name, or their full path where folder names on one machine repeat, followed by ` @` and the machine's mark name where that machine is not this computer; each creates a Workspace in that directory inside the Project, on that machine.

Where remote nodes run, an authority with `machinePlacement` offers Change machine ▸ after Move to Project in the Workspace menu, and the Tab, Panel and Agent row menus offer it too, as the [TUI's Change machine](../../orchbee/docs/machines.md#change-machine) describes; opening the list asks the host to read the machines' free capacity until it closes.

### Created Workspace activation

The initiating client captures an activation intent before an async Folder creation or the opening of a branch begins. Completion names an exact Workspace and waits for its publication, in either response/publication order. Only the newest live intent may activate it once. Workspace, Tab or Panel navigation, explicit same-row navigation, a newer creation or unmount retires the old intent. Grouping changes and publication of another context do not count as navigation. No Project identity participates in readiness, and a closed source cannot be resurrected by completion. Readiness and focus use committed React projections; a suspended or discarded render cannot publish membership or redirect an operation. A late completion still observes the latest committed projection.

## Project and Workspace drag

The sidebar drags as the TUI does (`apps/orchbee/docs/tui-shell-layout.md`), with one drag state for
the whole list rather than one per group. A primary mouse or pen press holds a Project heading or a
Workspace row; chevrons, +, ⋯, ×, Agent rows and Recents never start a drag, and touch long-press
stays outside this delivery. Movement of at least four CSS pixels latches the drag; until then a
release is an ordinary click. The gesture state is `idle`, `armed`, `dragging` with the move it
shows, or `settling`, and `sidebar-drag-state` holds its transitions.

**Destinations.** `sidebar-drag-destination` mirrors the TUI's destination rules over the canonical
order, and `readSidebarDragHit` reads what the pointer is over from the list as shown:

- On a Workspace entry, its Agent rows included, the upper half places the held Workspace before it
  and the lower half after it, and the held Workspace joins that entry's group, Recents included.
- A Project heading is one line, so the side away from the held entry decides, as the TUI's one-line
  rule does. A heading with no other Workspace shown under it, such as a folded Project's, takes a
  held Workspace in at the end of its list. Otherwise the heading is its Project's top edge: reached
  from above, the Workspace becomes the Project's first; reached from below, it follows the Workspace
  shown just above the heading.
- Projects land only on Project headings; a Project on a Workspace changes nothing.
- The drop area after the list, with the free space below it, ends a Project drag: **End of Projects**
  makes a held Project last. It exists only while a Project is latched, 30 px tall with a dashed strong
  border, and turns solid on the hovered surface while the pointer is on it. A held Workspace has no drop
  area: over the free space below the list it keeps the shown move, and it leaves its Project by landing
  on a Recents Workspace.
- Over the held entry, gaps, Recents' heading and destinations the order refuses, the shown move stays,
  so a pointer at rest never makes the list oscillate. Outside the list, and on a destination that
  changes nothing, the canonical order shows.

**Live order.** Each destination is one `navigation.configure` operation, `move-workspace` with its
destination Project or `move-project`, and the list shows the canonical order with that operation
applied as the Server would apply it: a Workspace move refills only its destination group's places in
the global order, and every other group keeps its exact positions. The held entry stands at its
destination and the other rows close up; a raised copy of the pressed row, on the overlay surface with
a ring and shadow, follows the pointer 8 px to its right, and nothing dims. A held Workspace becomes
current as the drag latches, without moving keyboard focus, keeps the current surface, and tucks away its
disclosure and Agent rows until it lands; a folded group shows the held Workspace alone under its
heading while it stands there. A held Project, never current, keeps its look and moves with its
Workspaces. Holding the list's top or bottom edge scrolls it one row every 120 ms. The shown order is
client presentation only; the canonical order changes only through the Server's publication.

**Commit and cancel.** Release commits the shown move through exactly one Action:
`workbench.workspace.reorder`, whose input carries the destination Project and the Workspace to land
before, or `workbench.project.reorder`. Its authority change is the Server's own `move-workspace` or
`move-project` operation, the same one the TUI sends; Move to Project in the Workspace menu keeps its
own `workspace.set-project` operation. The list keeps showing the move until the Action settles, so the
old order never flashes. A release outside the list, Esc, `pointercancel`, lost pointer capture,
window blur, a resize, unmount, or a canonical change of Project or Workspace order or membership
cancels without an Action and shows the canonical order again. A Workspace the drag made current stays
current however the drag ends. Pointer capture moves to the list's scroll region when the drag latches,
so a held row may leave one group's list for another's, and the browser's synthetic trailing click is
suppressed after a latched drag or an Esc that cancels a press.

**Keys.** While a press or drag holds the pointer, every key belongs to it, as in the TUI: the window's
capture phase takes each `keydown`, `keypress` and `keyup` before a terminal or the list sees it and
prevents its default, and a plain Esc cancels. Keys the browser or the operating system reserves, such
as closing a browser tab or switching windows, cannot be held back; switching windows blurs the window,
which cancels the drag.

## Workspace Agent overview

The sidebar renders zero or more main Agent rows directly beneath each Workspace, grouped or ungrouped: one for each Panel that holds a terminal in which the Server observes an Agent, in canonical Tab and Panel order. A main Agent row names the Panel's main terminal, as an Agent row when the main terminal runs an Agent, and otherwise by the terminal icon and its title. The Panel's child terminals that run Agents are its sub-Agent rows, in presentation order, one level deeper. It does not repeat Tab or Panel managers. `projectWorkbenchAgentOverview` resolves each observed Presentation against each Workspace's exact context; a Presentation this Workbench does not hold has no row. The Server owns detection, Agent labels and states; Workbench only projects them.

A folded Workspace shows its Agents on its third line. Where it has exactly one main Agent row and that row has no sub-Agents, the line names it: the main terminal's glyph and name, and what rows show at their end, as on that row; otherwise it holds the main rows' status lines, described below. The line is no target and has no tooltip or menu of its own: a press on it selects the Workspace and a right-click opens the Workspace's menu, as anywhere on the row. It never widens the row: what the sidebar cannot hold ends in an ellipsis.

A Workspace with no Agent has no Agent disclosure. Each Agent row is one line, as in the TUI: its sign, what names the Agent, and at its end what the person has [every row show](#row-cards), nothing at first. That is, in this order, the machine where it is another than this computer, how long the state has lasted, and the product's mark; the title gives way to them with an ellipsis. The mark stands at the outer edge and the time beside it, each in one column down the list. The machine is its `@` alone, in its color, and its whole name on the current row, under the pointer and with keyboard focus. A row whose terminal runs no Agent has only the machine to show. How long the state has lasted describes the row's control in the language's own words, shown or not. The sign is the state glyph at `icon-sm`. A hairline ties each row to what started it: one runs down under the Workspace's icon and turns into each main Agent's glyph, and a second, under a main Agent's glyph, turns into each of its sub-Agents'. The current Agent's row takes the current surface, which its Workspace then leaves to it, and a primary title, and the lines run on across it; every other row shows a secondary title, and under the pointer takes the hover fill and the primary text color. Every title is `body-sm`, the current row's and a Workspace's name too: the surface and the ink say what is current, and the list keeps one weight. The glyph's shape follows the state alone: a ring while idle, a dot while unknown, and a solid hexagon otherwise. Double-clicking a Done Agent's row tells the Session the person saw it finish, as typing into its terminal does. A right-click opens the Agent's menu, described below. What names the Agent follows the TUI's rule (`identity_title`): the name a person gave the Agent; then the Panel name a person chose, or else the title Agent reports and Panel metadata give the terminal; then the title of the conversation the Agent holds, where the Session sends one; then what the terminal's own title names; then the label the Server gave the terminal at creation. A Panel name fixes the title, so later terminal titles do not replace it. Blank text, an automatic number other than an Agent's name, a console's launch path, text that only names the provider, as an Agent's idle title does, and a Gemini CLI Agent's terminal title, which only reports its state and working folder, name nothing, and the provider then stands alone. The Server reads these as it does for the TUI, so a terminal this window has not attached is named too: `ServerAgentNameSource` reads the OBAP names list, the `workbench.panel-agent` `titles` and `read-presentations` reads, and the `workbench.panel-metadata` `read-presentations` read, four terminals a request within one deadline, again two seconds after each round or at once when the observed Agents change. A name or title applies only to the exact terminal incarnation it was read for; the metadata title is the Server's effective title, the last written among the records whose Agent and report-source guards the Agent satisfies; and until the Server first reports a terminal's title, the one this window last saw stands in. A failed read keeps what the last round read. The glyph and color mapping keeps a Done slot, which waits for the Server's Done state. Status priority is blocked, error, done, working, idle, unknown, with no color-only or animated status.

A right-click on a main Agent row opens its menu: Rename, Allow confirmations where the Server answers them, then a separated Close. A sub-Agent row offers Allow confirmations where the Server answers them, then a separated Close of its own child terminal. The Panel bottom bar's items open the same menus, and a child terminal without an Agent offers Close alone. Clients offer child Close only when the Server negotiates `child-terminal-actions`. Both act on the Agent's own Panel, named by its Tab and terminal Context, so they neither switch the view nor depend on the displayed Workspace. Rename opens the Panel name editor. A main row's Close asks first when one of the Panel's terminals runs something, then closes the Panel with every terminal it holds; a sub-Agent row's Close asks first when its child terminal runs something, then closes that child alone and leaves the Panel, its main terminal and its other children. The TUI first focuses the Agent's Panel, because its Panel actions act only on the focused Panel; this Client leaves the view where it is.

A main Agent row with sub-Agents starts folded, and a Workspace shows its rows from its first Agent on until this Client folds it, as the TUI does; each folds on its own. Under the pointer or focus, the main row's sign turns into a disclosure arrow alone, whose button is the sign's box; touch always shows the arrow; folded, a status line under the row lists its sub-Agents' state glyphs, most urgent first; unfolded, its sub-Agent rows follow. A fold is client-local. A Workspace this Client folded or unfolded stays so while it exists: through regrouping, ungrouping, dissolution, a collapsed Project, a hidden sidebar, main rows that come and go, and Agents that end and start again. A main row's unfold lasts while its Panel exists, through Panel moves, a folded Workspace, a hidden sidebar and sub-Agents that all end and start again. When a fold or a change of main rows removes the focused row, focus moves to the same terminal's row if it is still shown, else to the Workspace row. A folded Workspace's third line that does not name its one main row lists its main rows' status: where none has sub-Agents, one status line lists their glyphs in canonical order; otherwise each main row has a status line, in canonical order: the main row's glyph, which is its Agent's state glyph or else the terminal icon, then a thin divider and its sub-Agents' glyphs, most urgent first, each drawn as its row draws it; a main row without sub-Agents shows its glyph alone. The lines run under the row's end area, whose tools sit on the name line, to the row's end inset, as the TUI's status line spans the sidebar. Every glyph shows: those a line cannot hold wrap onto further lines that start after the divider, in the same order, the next main row starts a line of its own, and the row grows to hold them. A glyph is no target and has no tooltip: a press on it is a press on the row it stands in, whose accessible name says these states. While the rows are hidden the Workspace row's accessible name says those states. A held Workspace tucks away its own rows until the drag ends; its siblings keep theirs.

The row of the shown terminal takes the current surface. When that row is hidden under a folded main Agent row or a folded Workspace, the visible row that holds it takes it instead and the shown terminal's glyph in its status line carries a short underline; a third line that names the one main row carries no such sign.

`workbench.agent.navigate` targets only Workspace and terminal Presentation identity, confirms that the terminal still holds an Agent in that Workspace, except for a main row's terminal that runs no Agent, which it opens without that check, re-resolves current topology and then selects the exact Tab, Panel and child, removing conflicting zoom. Its existing Action/projection coordinator rejects stale or superseded focus. Agent listing and navigation never start an Agent.

Navigation origin and cancellation use the last committed React location; suspended or discarded
renders cannot redirect that intent. Target readiness still comes from the latest Agent observation
and runtime topology.

## Dependencies and ownership

Workbench owns the read model, action adapters, dialogs and client-local views. Tab Strip owns Tab semantics, UI owns menu/dialog primitives, and i18n owns copy. The Server owns structure, terminal Agent observations, filesystem validation, Git physical identity, revisions, storage and process reconciliation.

## Correctness and verification

The Server owns Worktree Git effects, races and retained partial results; Web owns stable routes and
unavailable identities.

## Delivery and recovery

This model stores nothing: each window projects it again from the Server's snapshots, which the protocol parser validates before use and never repairs. The Client View accepts only its current version-1 shape and rejects a malformed one without migration. See [publication-and-client-view.md](publication-and-client-view.md).
