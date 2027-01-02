# Native action menus

Menu text consumes `MenuLabel` and captured scope counts. The action owner projects these without forwarding launch profiles, concrete target IDs, draw proofs or captured requests; only geometric direction and selected color are needed by the shared label vocabulary. Profile display passes its optional saved name, while the original executable profile remains with its action.

## Interaction

Host capability admission is independent of Server availability. Optional OS effects without an
adapter are absent from menus; direct invocation rechecks the same capability and reports a
localized unsupported outcome. Shared Workbench actions retain their own admission rules. See
[TUI platform boundaries](tui-platforms.md).

`Ctrl+b Space`, `Ctrl+b ?` and `[keys].menu` open the global action menu. These keyboard routes remain
available without a permanent Actions button. There is no separate shortcut-help overlay: the
global menu is where keys are found, and `Ctrl+b ?` is the same action under the key people try
first when they look for help. Its query row takes typing at once, so `Ctrl+b ?` followed by a word
searches. Unmodified right-click opens a menu for a drawn
pane, Tab, Project, Workspace or Agent row. Opening or cancelling does not change focus. A right
press never reaches the pane's program, even one that reports mouse tracking. Shift gestures retain
the host-terminal bypass. Machines retains `Ctrl+b Shift+M`.
The sidebar footer opens Settings directly; no permanent Menu or Machines footer remains.
The Panel menu offers Rename after terminal commands, using the primary Presentation's shared override; the global
menu exposes the same operation as Rename Panel. Empty input restores the original name.
Both entry points use the [Panel label editor](native-panel-labels.md) without a new default key.
Clear terminal precedes Rename in the Panel menu and is also in the global menu. Its
English and Chinese labels match the GUI terminal viewport command, which precedes the GUI
Panel section. It runs without a confirmation, as the CLI and GUI do: it invokes the existing
[exact-terminal clear](native-cli-query.md#clear-terminal-output) on the displayed primary or
child terminal, sends no Shell input and changes no process, file or controller. It adds no
clear-history option or new default key. The bounded FIFO carries the exact admitted viewer
incarnation once; stale work is dropped without retargeting. The status distinguishes complete,
cleanup-unconfirmed, refused, unavailable and unknown outcomes, and unknown delivery is never
retried. The clear needs this Client's attachment to the focused terminal, not control of it, so a
view-only Panel still clears. While the focused terminal waits to reattach after its attachment was
lost, the row shows the GUI's Terminal disconnected reason, and the request refuses by the same rule;
a refusal only the Server can answer, such as a full-screen program, stays a status after the attempt.
Rename continues to address the primary Presentation independently of the displayed child.
The global menu also holds Back to last focused panel, the [Last Panel](native-context-selection.md#last-panel) step (`Ctrl+b ;`), which shares the GUI
Workbench identity `workbench.panel.focus-last`.
The Workspace sidebar admits right-click only for an exact, still-present row on the
current machine and painted Session. It uses the existing Workspace menu and never
requests a machine or context switch on opening or cancellation.

The Panel menu follows Split down with a separated group of two rows, as the GUI's terminal and
Panel menus do. **New child terminal** starts a child terminal with the default launch profile, and
**Start in new child terminal ▸** lists the saved Launch Profiles and the Agents as the New Tab menu
does, its More Agents ▸ included. The second row is omitted where it would list the
default alone, such as on another machine than this computer, which starts its System shell alone.
An Agent starts as the new shell's first command. The global menu holds the same rows, and also offers **Child terminals ▸** for a
Panel with children: it lists the child terminals, where choosing the shown one returns to the main
terminal, then the same group and, while a child is shown, **Close child terminal…**. It also
holds **Select next child terminal** and **Select previous child terminal** (`Ctrl+b )` and
`Ctrl+b (`, `[keys].next_child_terminal` and `[keys].previous_child_terminal`), which share the GUI
Workbench identities `workbench.panel.child-terminal.select-next` and
`workbench.panel.child-terminal.select-previous`. They show the focused Panel's next or previous
terminal, the main terminal and then each child terminal, wrapping at both ends, and stay grey while
that Panel has no child terminal. The GUI's `workbench.panel.child-terminal.toggle` has no TUI
counterpart.

**Move to… ▸** (`Ctrl+b .`, `workbench.panel.content.move`, the GUI's) lists where the focused Panel's
content can go, under that content's name, as the GUI's list does: **Move to new Tab** and **Move to
new floating window**; under **Into Tab** each other Tab of its Area, at its right end; under **New
Tab in Area** each other Area of Tabs of its Workspace, the layout's first and then each floating
window, which ends with `Floating window`, an Area of the layout ending with where it sits while
another row reads the same, as set out below; and under **Other Workspace** each other Workspace, as
a new Tab of its layout. A Panel holds one content, so the list names no other Panel to join and no
split of its own Panel. A grey row ends with why: the new Tab while the Panel is all its Tab holds,
and the new floating window while it is all a floating window holds; an Area with no other Tab lists
one grey row that says so. The list opens on its first row that can run. A row sends
`content.move` as the [Area commands](../../../schemas/workbench/README.md#area-commands) define it;
this window then shows the content where it lands and gives it the keyboard, in its new Tab, the
other Tab or Workspace, or the new floating window, unless the person acted meanwhile, as
[floating Areas](native-context-selection.md#floating-areas) sets out. The row and the list exist
only for a Session that serves the Area commands; the key says the action is unavailable otherwise.

**Close {name}…** (`workbench.panel.content.target.close`, the GUI's close of one content) closes
one content of a Panel that holds several; the global menu offers it, after Move to…, for the
focused Panel's shown content. A file runs nothing and closes at once. A terminal closes with its
child terminals: its Panel takes the focus, and the content's question, `Close {name}?`, asks only
when the Server finds something running, as the
[Panel close confirmation](native-panel-close-confirmation.md) sets out. A Panel's only content
closes with the Panel's own Close, and **Close panel…** closes every content its Panel holds.

A Session that serves the Area commands also offers the [floating
windows](native-context-selection.md#floating-areas). **Float Panel** (`workbench.panel.float`, the
GUI's) follows the child terminal rows in the Panel menu and Close {name}… in the global menu; it
sends `panel.relocate` to a new floating window, which this window then shows, and stays grey for a
Panel that is already all a floating window holds. The global menu's Area group holds **Focus next
Area** (`Ctrl+b F`, `workbench.focus.next-region`, the GUI's) while the Workspace holds more than
one Area of Tabs, **Maximize / Restore Area** (`Ctrl+b Z`, `workbench.area.maximize.toggle`, the
GUI's) while its layout splits more than one or this window shows a floating window. While the
layout splits more than one Area and this window focuses one of them, it also holds **Float Area**
(`workbench.area.relocate`, the GUI's), which sends `area.relocate` to a floating window that this
window then shows, **Merge into Area… ▸** (`workbench.area.merge`, the GUI's), which lists a **Merge
into Area “{name}”** row for each Area that shares an edge with it, named by the Tab that Area
shows, and sends `area.merge`, and **Close Area** (`workbench.area.close`, the GUI's), which closes
all its Tabs as a [Tab close set](native-tab-close-sets.md) does. While this window shows a floating
window, the group holds **Put back in layout** (`workbench.area.relocate`), which sends
`area.relocate` into the layout unless the merge row already reads so, **Shrink to Picture in
Picture** (`orchbee.native.floating.shrink`), the merge, **Dock to current Tab**
(`orchbee.native.floating.dock`) while the window holds one Tab with one Panel and the Area
this window focused last in the layout shows a Tab, which sends `panel.relocate` to put that Panel
right of that Tab's Panels and then shows it there, and **Close Floating Window**
(`workbench.floating.close`, the GUI's), which counts the contents it closes when there are several
and closes all its Tabs as a Tab close set does. The merge is **Merge into Area “{name}”**
(`workbench.floating.merge`, the GUI's) while the layout splits one Area, naming the Tab the Area
this window focused last in the layout shows, or **Put back in layout** while that Area holds no
Tab; while the layout splits several, Merge into Area… lists each of them instead. A move or merge
the Server refuses because it would leave the layout without an Area of Tabs says so; one that no
longer changes anything says it was not applied.

An Area's own menu, titled with its name, opens by a right-click on the blank cells of an Area's
Tab row while the layout splits several Areas, and on the blank cells of a floating window's title
row; either first focuses an Area or window drawn without the focus. The blank cells of the only
Area's Tab row keep listing the new-Tab profiles as its `+` does. For an Area of the layout it holds Maximize / Restore Area, Float Area, a **Merge into
Area “{name}”** row for each Area beside it that shows a Tab, and a separated Close Area, as the
GUI's Area menu does; for a floating window, Put back in layout, a merge row for each Area of the
layout that shows a Tab and, while the window holds one Tab with one Panel, Dock to current Tab, or
only Put back in layout, which merges, while the layout's one Area holds none.

An Area goes by the Tab it shows, so Areas that show Tabs of one title would give a menu rows that
read the same. Wherever one menu or list names Areas of the layout, as the merge rows and the Area
rows of Move to… and Move Tab To… do, two or more of its rows that would read the same each add
where their Area sits, as the GUI's do: the third of the layout, across and down, that the Area's
center falls in by the layout's split shares with the File Bar left out, so every window says the
same; a center on the line between two thirds counts as the
middle. The place reads as left, right, top, bottom, top left, top right, bottom left, bottom right
or middle, and rows still alike add their place among themselves in reading order, top to bottom,
then left to right. A merge row says it in its words, as **Merge into Area “Command Prompt” on the
left** (`并入左边的“命令提示符”区域`) or **Merge into the 2nd Area “Command Prompt” in the middle**
(`并入中间第 2 个“命令提示符”区域`), and an Area row of Move to… or Move Tab To… ends with it,
where a floating window's row ends with `Floating window`, as `On the left` (`左边`) or `2nd in the
middle` (`中间第 2 个`). A floating window's row, which says what it is, takes no place and makes no
other row alike; rows that read apart stay as they are.

The main Agent row and the main terminal it represents offer Rename and Close for the whole
Panel. Allow confirmations appears when the Server can answer for that Agent. An Agent row also
offers Show the time in the list and Show the Agent type in the list as a section of their own, which
read Hide while rows show that part: the two choices of an
[Agent's card](../../../docs/tui/overlays-and-status.md#an-agents-card), which act on every Agent's row
and move no focus. A sub-Agent row
offers **Close child terminal**, which resolves that exact child before it asks. Where remote nodes
run and the Session has saved another machine, Change machine ▸ for the row's terminal stands just
before the close rows of each of these rows, as [machines.md](machines.md#change-machine) describes. Session support
for scoped child actions gates both starting an Agent in a child and closing an individual child.
The confirmation is scoped to the child, and once the Server accepts the close the child leaves its
Panel and a Panel that showed it shows its main terminal, as the
[Panel lifecycle](native-panel-lifecycle.md#state-and-transition-contract) sets out.

Allow confirmations opens beside the row without moving focus and lists Off, This Agent only and Always for the Agent's type, with a check on the choice the Server reports; the check moves when the Server's row does. `Ctrl+b y` and the global menu's Allow confirmations row open the same answers under an "Allow confirmations" heading for the Agent in view: the focused Panel's, else another the active Tab shows. While the Server offers to answer that Agent's confirmations, they list This Agent only, Always for the Agent's type and No instead, with no check; No ends the offers for every Agent. The key has no `[keys]` name, the global row shows only while there is such an Agent, and a menu whose Agent's row leaves closes. The rest of a pasted packet after `Ctrl+b y` reaches no terminal.

While the focused terminal's Agent stands at its usage limit, the global menu holds Resume after quota reset or Don't resume after quota reset, whichever changes what follows, as the [status line](workbench-client-runtime.md#quota-resume-rows) does beside it. They share the GUI's identities `terminal.quota-resume.request` and `terminal.quota-resume.decline` and have no key.

A context menu's frame title names its target, and a `+` creation menu names what it creates; a Tab menu uses the Tab's shared displayed name, and a Workspace menu follows the Workspace's name as it changes under the open menu. A row that acts on that target alone shows only its verb in both locales, such as Rename, Close, Ungroup, Pin or Maximize / Restore; Close drops its ellipsis with the noun. Rows that name another object or a counted set keep their full text. The global menu, dialog titles and tooltips keep each action's full name, which the prose of these documents also uses. Each row kind has one shared menu. A Project menu holds the rows that start work, which a paragraph below describes, then a separated Rename and a separated Ungroup. A Workspace menu leads with Start Agent ▸ and the rows that start work from that Workspace, then holds Move to Project ▸, Change machine ▸ where the TUI reaches saved machines and Rename, then a separated Close. Availability reasons take the frame's bottom edge; a Git refusal removes Git-only rows under a fresh draw token.

A pointer-opened menu follows the press: its frame starts at the pressed column on the row below the complete painted trigger (a sidebar row, Tab or group header, otherwise the pressed cell), else ends on the row above it, and shifts left to stay inside the viewport. Height yields to scrolling before covering the trigger row; fewer than three rows on both sides keeps the existing recovery surface. A keyboard-opened sidebar row menu opens beside its row, top edge level with it, moving up only to fit; other keyboard menus stay centered. While a pointer-opened row menu is open, its row keeps the hover fill; a keyboard-opened one keeps the sidebar focus on its row. Placement changes no target or focus. `docs/tui/layout.md` owns the general geometry.

Object and creation context menus omit header X controls, footer hints and selection counters, and publish no hidden hit targets for those omitted controls. A context submenu cascades beside its parent as an untitled frame: Right or Enter on a submenu row, or a click on it, opens the child level with that row. The global menu's New Tab is a command as well, as a [Session switcher](session-switcher.md#in-the-tui) row is: Enter or a click on the row starts one with the default launch profile, while Right or a click on its `▸` opens the submenu. While the global menu's query has text, New Tab opens its submenu with the query instead, since a profile inside it may be what matched; without a default it can start, New Tab always opens it. The parent stays painted without input; its opening row keeps the selection fill without the marker. Left or Esc in the child, or a click anywhere on the painted parent, returns to the parent with the opening row as its candidate; a click on another enabled parent row returns with that row as the candidate instead. Esc in the root and an outside click close the whole menu. A pointer that rests 200 ms on a submenu row other than such a command opens it as a click would; on a row still waiting for discovery the rest holds and opens it when discovery enables the row, without another movement. While a child is open, a pointer that stays still for 300 ms over another enabled parent row returns there as that row's click does; every movement restarts the wait, so a diagonal path toward the child may cross parent rows, and reaching the child, the opening row or the frame cancels it. Esc, outside dismissal and returning from a submenu retain the existing owner and draw guards. The global menu's new-Tab submenu still replaces its parent and carries the query, and the global menu keeps its title and discovery controls.

GUI Clients take these compositions: the sidebar's Project and Workspace row menus and the panel menus in `apps/web`, and the Tab, group header and New Tab menus in `packages/tab-strip`. A Web or Desktop window opens no popup terminal yet and withholds popup configured commands. GUI menus carry no frame title, because each menu's accessible name already names its target, and they open at the press and cascade with the platform's context-menu behavior rather than the TUI's cell geometry and timings. The GUI Tab menu offers no Add to group ▸ for now, while a grouped Tab keeps Remove from group. The GUI New Tab menu has no query row, so it lists up to five Agents as a section of its own and more as one Agents row whose submenu holds them under a search field, in the form it opened with until it closes, and a row's menu adds New File after New Web Page, then Git Graph where the Session draws graphs. The New Tab button names an unnamed profile as its Settings page does. Without a Workspace it opens no menu rather than disabled rows, and a profile the window cannot start, such as a system shell other than the default, refuses with the Settings recovery notice when chosen. A GUI pane menu opens from the terminal viewport, below the terminal's own commands such as Copy and Paste, and from the panel header's options button and right-click; the header's menu has no Type here row. It says Maximize or Restore, by the panel's state, where the TUI row reads Maximize / Restore, and has no GUI-only row. Its rows show their shortcuts, because opening a pane menu focuses its panel.

The presentation decision consumes the root target, retained parent chain, exact menu token,
viewport, locale, theme and owner-derived unavailable reasons. It changes no action identity,
selection, capture or execution boundary. A refused frame publishes no row or control authority;
successful context frames expose only their actual content, controls and surface.

A Tab menu holds Move Tab To… ▸ where the Session serves the Area commands, Rename and Pin or
Unpin, then Add to group ▸ and, while a target Tab is grouped,
Remove from group, then, where remote nodes run, Change machine ▸ for the Tab the menu opened on,
or for a Tab that is one web page and the menu's only target, that page's rows, which in the TUI
are Copy URL, then the red close rows: Close and, when it would close something, Close N other
Tabs…. While the target belongs to a
selected set, these rows name its count instead, as in Pin selected 2 Tabs.
**Move Tab To… ▸** (`workbench.tab.relocate`, the GUI's) lists where the Tab goes with all its
Panels, under its name, as the GUI's list does: **New Area right** and **New Area below** beside its
Area of the layout, or beside the one this window focused last there from a floating window, **New
floating window**, then under **Area** each other Area of Tabs of its Workspace, the layout's in its
order and then each floating window, which ends with `Floating window`, an Area of the layout ending
with where it sits while another row reads the same, as Move to… does, and under **Other
Workspace** each other Workspace. A row sends `tab.relocate`, and this window then shows the Tab
where it lands. The new Areas stay grey, with `Already alone in its Area`, for a Tab that is all its
Area of the layout holds, and the new floating window, with `Already alone in a floating window`,
for one that is all a floating window holds. The TUI's Tab row takes no keyboard focus, so
`Ctrl+b .` keeps opening Move to… for the focused Panel's content.
Add to group ▸ lists the other groups in strip order, then a separated New group…. A group header's
menu, titled with the group's name and Tab count, holds Move group to… ▸ where the Session serves
the Area commands, New Tab in group, Rename and Group color ▸, then Ungroup and the red Close; a
click on the header already folds the group and dragging moves it. **Move group to… ▸** (`把分组移到…`)
lists Move Tab To…'s places under the group's name, grey alike while the group is all its Area
holds, and its row sends `tab.relocate` of the whole group, which keeps its name and color; this
window then shows the group's first Tab where it lands. A Tab moved alone leaves its group.
Right-clicking the new-Tab button, or a click on the `[v]` beside it, lists
the saved launch profiles, the default first and marked Default, then, apart from them, Agents by
product name: the five most used ones, which are the first five the picker lists as Recent or
Installed, and **More Agents ▸** for the others. Up to six are all listed, without that row. Both
lists keep the order of popularity whatever was started last, so starting an Agent moves no row.
`[v]` is painted only while the menu holds more than one row and the strip has room for it. An
Agent row starts that Agent in a new Tab of the current Workspace without a question, through the
[Start Agent picker](start-agent-picker.md)'s new-Tab place. The rows come from the Session's Agent catalog as already held
and are fixed when the menu opens, so a catalog that arrives later reorders nothing. Each opening also
asks the Server to look again, as the lists of Agents in a child terminal's and a Workspace's menu do,
so an Agent installed since is there at the next opening, and in a More Agents ▸ opened after the
lookup ended, which holds every Agent the menu beneath it does not list. A pane's and a Workspace's
menu only lead to
such a list and open for much else, so they ask once the last lookup is a minute old: on macOS and
Linux one lookup starts the person's login shell. A menu whose terminals would start on another
machine lists no Agent and asks for none. While a lookup runs the menu lists what is
known, and a provider still being checked or not found is never listed. Where the picker could not
start an Agent in a new Tab — no Agent launch on this host, a Session that cannot start Agents, no
catalog, or no current Workspace — the profiles stand alone. With a single profile and no Agent it opens no
menu, because a click already creates a Tab with the default. Where the new Tab would open on
another machine than this computer, this menu and the global menu's new-Tab submenu hold that
machine's System shell alone, marked Default, without Agents, as
[Remote machines](machines.md#change-machine) states. These menus open through the
[group configuration owner](native-tab-groups.md#pointer-arrangement-and-menu-navigation).
A pane menu, titled with the panel's name, leads with Copy for the focused panel, then holds
Find in terminal, Clear terminal, Rename, Split right and Split down, Maximize / Restore only beside another panel and Type here only while another window
holds that panel's size, [Open Ports & Processes](native-ports-and-processes.md), [Open Usage](native-usage-page.md), where remote nodes run Change machine ▸ for the panel's main terminal, then the red Close. That Close acts on the terminal the menu opened on, as the GUI terminal menu's does: on the main terminal it closes the panel with every terminal it holds, as Close panel… does, and on a child terminal its drawer shows it closes that child alone, as Close child terminal… does, asking first only when it runs something; where the Session closes no child terminal alone, a child terminal's menu has no Close. Close panel… in the global menu and its key keep closing the whole panel while it shows a child terminal; dragging a divider resizes, keyboard resizing keeps its
keys, and copy mode keeps its key and global menu row. The global menu also exposes the new-Tab submenu for keyboard
users.

Copy (`复制`) is a pane-only row whose label and catalog identity (`terminal.selection.copy`) match the
GUI terminal menu. It starts one ordinary selection export on the copy-on-select clipboard path. It takes
no copy-mode ownership, keeps the Host selection, adds no clipboard write of its own, reports success
silently, and reports failure with the ordinary copy notice. The row is enabled while the focused panel's
selection is settled and idle. While a gesture or export is pending it is disabled as busy, and with no
selection it stays visible and disabled with the reason `Select text first`. A panel that is
not focused or has no frame omits the row, because the copy acts only on the focused panel's selection.
Keyboard copy mode keeps its own entry and keys.

Find in terminal sits in the pane menu between Copy and Clear terminal and in the global
menu, both showing the Find shortcut. Choosing the pane row focuses that
panel, then opens the [Find bar](native-terminal-find.md) on it. Both rows share the shortcut's
rule: they are disabled with Terminal disconnected exactly when the shortcut would refuse with that
notice. A panel too small for the bar keeps the row enabled; choosing it shows the bar's notice.

The global menu and its submenus include a query row, and so do an Open Existing Branch ▸ and a
More Agents ▸ of more than twelve rows. That More Agents ▸ shows twelve rows and scrolls, and its
query finds the Agents the menu beneath it lists as well. Printable characters and Space edit the
query directly; Backspace removes the previous grapheme, Ctrl+u clears it from the end, and the
other shared readline keys of the [native line editor](native-line-editor.md) edit it at its cursor
while arrows and Home/End keep navigating the menu. The query is limited
to 128 UTF-8 bytes, and menu capture keeps typed characters out of the terminal program. Outside the
global menu, matching uses a case-insensitive fuzzy subsequence over localized action labels,
reviewed localized semantic aliases and the current effective shortcut. A matching child action makes its parent submenu
searchable; opening it carries the query into the ordinary child menu, where the child actions are
filtered under their existing ownership and availability rules. The query row shows the filtered
count, and an empty result set shows a localized no-results state. A Change machine list past eight
saved machines also leads with a query row under the same keys. It starts empty, since what found its
parent row is no machine's name, and matches a machine's name or address as the Settings filter does.

The global menu lists Actions as the GUI's Search does. It is a fixed box, `min(96, width − 4)` by
`min(26, height − 2)` cells, centered in the window however it opened, with a blank row above its
query from 18 rows and a placeholder in the query until something is typed. A submenu it opens goes
on in the same box under the name of the row that opened it, with its blank row, divider and footer
and no filter strip, and leads with a query whatever it lists, which reads as the box's own: a
placeholder until something is typed, then how many of its rows can run. Before any text it lists up
to three Actions chosen from it since the Client started, a submenu included and Search itself not,
under Recent, then every other Action that can run under the category it declares: Navigation, Panels,
Tabs, Workspaces, Projects, Agents, Input, Application and Window. Each word of a query must match
the name in either language, a reviewed alias, a submenu's own rows or the category; `search_match`
ranks the matches, and a tie goes to the Action chosen more recently, then to the shorter name.
Rows that cannot run follow every row that can, each ending with its reason where the reason has
words and otherwise, as a key row always does, with its key; the query row counts the rows that can
run once something is typed. A row shows the matched
characters bold and underlined, then its category unless a heading names it, after its name in the
other language when that is what matched, and ends with its key.
Below 60 columns a row shows its name alone. Keys move only through rows that can run and stop at
both ends; after the wheel took the candidate out of view, Up or Down first brings it back. A
heading gives way before the only row there is room for.

Keys that work only inside a mode also have rows, so a search finds every key the Client takes.
These key rows answer a search only: the unsearched menu lists what it can run, and a key row
appears once a query matches it. Each row names its mode before the key's own words, as in Copy mode
· Search, and shows the key; the plain prefix keys (Tab 1..9, sending the prefix to the terminal and
cancelling the prefix) name only themselves. Search also matches each key row on help, and on its
mode's word. A key row is always disabled, because it works in keyboard copy mode, while the sidebar
has the keyboard, or only as a key; it shows no reason, and choosing one changes nothing. A copy key
that needs the clipboard, and the sidebar's search key without sidebar search, are hidden as their
keys are. The new-Tab submenu retains quick default creation and also lists the confirmed device
launch profiles, calling one without a name by the command it starts, System shell or Custom
executable, as the GUI does, then every Agent, those the `[v]` menu lists itself first, so a search
of the global menu for an Agent finds New Tab as well. Each saved choice names its profile and creates one Tab
with that profile's literal executable and arguments; it never changes the shared default. System
shell uses the native system-shell resolver only after the current origin establishes a direct local
Session, independently of the configured default profile. A remote or unknown origin refuses that
one-time system-shell choice; ordinary quick default creation still resolves on the executing
Worker. Custom choices retain their literal paths and arguments. The chosen name appears in the
creation notice. Removed, changed, invalid or unsupported choices refuse with a Settings recovery
notice, without falling back or creating a replacement. Profile choices in an empty compatibility
slot require selecting or creating a Workspace first. Esc and the existing parent-return, scrolling,
narrow-layout and draw-authority rules apply unchanged. The local adapter matches Desktop's
saved-profile semantics; command catalog IDs and CLI `--profile` retain their separate existing
catalog authority. Close Workspace…, Close and Remove Worktree…, Close panel… and Tab Close intents declare
`ActionTone::Destructive`; the shared metadata and action/row controls resolve that label through
`accent-destructive`. The Tab Close confirmation uses the same intent tone. Cancel, metadata edits,
Project Ungroup, Tab group Ungroup and color choices remain ordinary; a red palette choice is a
value, not destructive intent. These labels are not error statuses. Disabled rows use
`text-disabled` and acquire no pointer state; enabled intent retains the row's independent focus,
provisional, hover and held-press cues. The theme owner supplies all shipped and reduced-color
values and any required native contrast pair. Ctrl+click toggles a Tab's selection mark, and the
global menu selects all Tabs or keeps only the current one; Shift gestures stay with the host
terminal, so range selection has no native gesture. Tab actions configure the captured selected set
when their target belongs to it. [Typed row scope and saved color](#tab-scope-and-current-values)
make the affected set explicit without changing the underlying operation. Selection or
selected-member changes revoke the menu proof; background metadata actions keep the current terminal
attached. Moving the current Tab uses GUI group boundaries, including collapsed neighbors. Metadata
actions preserve the current terminal; a submenu retains its exact addressed Tab.

Recurring menu and prefix actions share one native metadata projection: a stable action identity,
category and reviewed semantic search aliases. Dynamic group color, group index and parameterized
resize input remain typed `ClientAction` or `MenuAction` data rather than becoming row-derived
identities; direction-specific IDs reuse an owning GUI catalog only where that catalog already
defines the same operation. Configured command IDs remain opaque and unchanged. Menu rows obtain
effective chords from the resolved per-Client binding registry, including overrides and shadowing.
A menu row shows the first effective chord only when an explicit `MenuTarget` plus `MenuAction`
mapping has the same dispatch meaning; a current-Tab or current-Workspace binding is never advertised
for a background object merely because both actions share metadata. Menu execution still uses its
typed target, exact coordinator proof and owner-derived availability; metadata and displayed chords
grant no execution authority. Search aliases find only admitted actions in the global menu and its
searchable child menus; they do not expose command identities or hidden configuration commands.

The global Detach action states its effect in localized wording: only the current Client
detaches, and terminal programs keep running. Its search aliases add the words people use for
leaving, quit and exit (退出 and 关闭 in Chinese), so search finds it without renaming it.
This differs from closing a Panel, Tab or Workspace; the existing detach/reconnect behavior and
confirmation policy remain unchanged.

The global Update row, identity `workbench.client.update` as in the window, has no default key and
appears only while Update is offered, on Windows, macOS or Linux in a test or release build that
the automatic-update switch admits. Automatic runs only download and stage a version, which the
release store, read every ten seconds, records as ready; only a person's action, which
[opening Orchbee](windows-cli-configuration.md#opening-orchbee-with-a-ready-version) is too, or a
fallback, makes a version active. The row offers the ready version while it is newer than both the
store's active version and this Client and the store does not hold it back, with the control's
sentence, Update · Update to Orchbee {version}. Terminals keep running. Choosing it runs the store's
active Client as `<stem> install <version> --format json`, which makes the staged version active
without a download, while the status line says Installing the update… (`正在安装更新…`). An install that
fails changes nothing but for a version found
[damaged](windows-cli-configuration.md#damaged-stored-versions), which is no longer offered until it
is downloaded again, and says Couldn't install the update. Try again, or run orchbee update.; a row
chosen once nothing is offered says There's nothing to update right now.

Once the store's active version is newer than this Client, or the store moved off this Client's
version, which it holds or holds back after a fallback, the TUI switches to that version by itself,
with nothing to confirm, whichever action made it active; until it leaves, the row offers that
version. The switch checks that the version joins the running Session: the Session's answer lists
`compatibility-window` and the active manifest's `client` component lists the `client-server`
generation this connection negotiated. A version that joins switches at once, and the new version
moves the Session as below, as does a Server of a release after 0.1.0-beta.30 by itself. The TUI
whose Update made the version active, and a switch whose version
cannot join, first let the active version's own `orchbee` decide in the background whether the
Session restarts: it reads the Session with `status server`, and a Session that runs that version
or a newer one, or one the version joins whose restart tier is neither `recommended` nor
`required`, needs nothing. Otherwise it runs `server restart`, which keeps every terminal, while
the status line says Restarting Session… (`正在重启会话…`). While that restart first waits for the
Session's managed machines to install the version, which `status server` reads as
`machineUpdates`, the status line says Updating Orchbee on {n} machines…
(`正在更新 {n} 台机器上的 Orchbee…`) instead, read again every two seconds for at most five minutes. A restart
already running in the Session, such as the Server's own move, answers `busy`: the decision waits
five seconds and decides again, for as long as such a restart may take. A restart that answers
`restarted` switches as a joining Session does. A Terminal Host whose own tier is `required`, a
restart refused `host` or `hosts-full`, or a Session too old to hand its terminals over keeps no
terminal: the TUI asks Restart terminals to update? (`重启终端以完成更新？`) and arms Restart as a
move's question does. Restart reads the Session again, and only while its terminals still cannot
be kept stops it through the TUI's own connection, as a stop action does; once the stop has ended
it switches as a joining Session does, so the new version starts the Session and every terminal
restarts in its folder from the final capture. A Session that meanwhile runs that version or a
newer one closes a question still shown with The Session was updated in the meantime. No terminals
restart. Cancel, or any other refusal, still switches to a version that joins, whose own move of
the Session then waits as below; a version that cannot join leaves the TUI on its version, the
status line says why, in the words of a waiting Session move below, and Update or a reconnect tries
the switch again. When it switches, the TUI
restores the console and exits with status `75` to an announcing
[launcher](../../orchbee-launcher/README.md#relaunch-protocol). Without one, a macOS or Linux TUI
replaces its own process with the store's active Client, read again, with the same arguments and
environment and no blocked signal, so the new version opens in the same terminal under the same
parent; on Windows, or when that replacement cannot start, it exits with `0` and one line naming the
command that opens that version. A macOS or Linux TUI that no launcher started, the replacement included,
[records its own failure](../../../proposals/platform/automatic-updates.md#what-counts-and-who-records-it)
as a launcher would: a replacement that cannot start, a failed join that a launcher would see as
status `76`, and a panic each run the previous version's Client-failure helper. A Windows TUI that
no launcher started exits rather than waiting for the new version: the process it would wait in
runs the old version's program, which then stays until the new one ends.

A TUI that joins a local Session whose Server named an older product version in its handshake
moves that Session onto its own version by itself, once, with nothing to confirm, unless the
store's active version is newer, which the TUI switches to instead, or the store holds this
Client's version back:
its own `orchbee` runs `server restart` in the background, whatever the restart tier says, while
the status line says Updating the Session. Terminals keep running. (`正在更新会话，终端继续运行。`),
or Updating Orchbee on {n} machines… while the restart first waits for managed machines, which it
does only for a Server of another version than the program that restarts it,
and the TUI's connection reconnects to the new Server. A start the Session refuses as too old runs
the same restart first and joins once it succeeded. When the restart answers that the Session's
terminals cannot move (`session-too-old`, `host` or `hosts-full`) and the store holds the Client of
the Session's version, the start asks Restart terminals to update? in its console, since no other
build can stop that Session while its terminals run: that Client runs `server stop` for the Session
there, which a release does only once the person types the Session's name at its prompt, and the
start then begins again on this version with every terminal restarted. Where that Client requires
`--confirm` instead, as a development or test build does and a macOS release before 0.1.0-beta.14 or
a Linux release before 0.1.0-beta.25 did, the start asks for the name itself, in the same words, and
passes `--confirm`. In every other case, and once the question is declined or the stop fails, the
TUI says to run `server stop` with the Orchbee that started that Session.
A running background program, an older Client that cannot reconnect by itself,
another update of the Session still under way, or a failed restart leaves the Session on its
version: the status line says why, and the Update row and control offer the move, Update · Update
the Session to Orchbee {version}. Terminals keep running. Choosing it, or a reconnect, tries again.
For the first three, a Session whose Server runs a release after 0.1.0-beta.30 also moves by itself
once the cause ends, when the version it waits for is the store's active one, so the status line
says so in place of asking for Update, such as Once that ends, the Session updates by itself.
(`等它结束后，会话会自行更新。`); a Server of 0.1.0-beta.30 or older never moves its Session while
terminals run.
A Host that must be replaced, every Host slot taken by older Hosts whose terminals no Keeper holds,
or a Session too old to hand its terminals over keeps no terminal: the status line says so, and
choosing Update asks Restart
terminals to update? first. Restart reads the Session again, and only while its terminals still
cannot be kept stops it through the TUI's own connection and starts it with this version, which the
TUI rejoins with every terminal restarted. A version the store makes active switches the TUI
instead.
Another Client, such as a Desktop window of another version, may move the Session meanwhile: once
the TUI's connection reads it on the TUI's version or a newer one, the move it offered ends and its
notice clears, and a Restart terminals to update? question still shown closes with The Session was
updated in the meantime. No terminals restart. (`会话已在此期间更新，无需重启终端。`). The move and
the confirmed Host replacement first read `status server` and change nothing when the Session runs
that version or a newer one, so nothing moves a newer Session back.

A local Session that runs the TUI's version, from the start or once such a move succeeded, can
still run terminals on a Terminal Host of an older version. Its own `orchbee` then reads
`status server` every two seconds for three minutes, then every fifteen, for at most twelve
minutes, while [`server.moves`](native-runtime-status.md#status-server) says `running`. Once the
moves end, `stopped` or `settled`, with terminals in `left`, while Update offers nothing newer,
the status line names the first of them in the sidebar's order, by the name the sidebar shows for
its Agent, else by the name its Panel shows, with its Workspace, until the person's next action:
"api" (orchbee) couldn't move to the new version. It keeps running on the old one.
(`“api”（orchbee）没能迁到新版本，会继续在旧版本上运行。`), or with more, "api" (orchbee) and 2
other terminals couldn't move to the new version. They keep running on the old one.
(`“api”（orchbee）等 3 个终端没能迁到新版本，会继续在旧版本上运行。`). No Update is offered for
them and nothing restarts the Session, whose Worker does not move them again. The global Terminals
on the old version… row (`仍在旧版本上的终端…`), identity
`orchbee.native.update.left-terminals.open`, with no default key, appears while such terminals still
run and no Update is offered. It opens their list over the TUI, Terminals on the Old Version
(`仍在旧版本上的终端`): They keep running as they are. Restarting one ends the program in it and
starts it again in its folder on the new version.
(`它们会照常运行。重启会结束其中正在运行的程序，并在原文件夹中用新版本重新启动。`), then each
terminal in the sidebar's order by that name and its Workspace, over its Agent and state as the
sidebar words them, with Go to (`前往`) and Restart (`重启`) on its row, then Restart All
(`全部重启`) and Close (`关闭`). The list opens with the focus on Close; Tab and Shift+Tab move
through its enabled buttons, ↑ and ↓ to the same button of the row above or below, Enter takes the
focused one, `a` is Restart All, and Esc, Close, `[x]` and a press outside close it. Go to closes
the list and shows the terminal, focused, as its sidebar row does. Restart asks nothing more: it
places the terminal on This computer again, one at a time, without asking whether it is idle, which
restarts it in its folder on the Session's own Host. Its row says Restarting… (`正在重启…`) until
the terminal leaves the list, and a restart that fails says Couldn't restart. It keeps running on
the old version. (`未能重启，仍在旧版本上运行。`) on its row only. Closing the list stops no
restart, and the status line then names the terminals still left; once none is left, the list
closes and the notice clears. While Update offers a newer version, the row is not offered, and
that version's Worker moves those terminals again.

Each displayed chord occupies a separate right-aligned slot after the navigation track and localized
label, with at least one blank cell between the label and chord. The chord remains complete;
constrained rows truncate the label first and omit the whole chord only when the remaining row cannot
preserve the marker, a usable label and the gap.

Selected/other/trailing Close and group Close show their frozen affected count, then open one
[complete-set confirmation](native-tab-close-sets.md). Relative Close protects pinned Tabs;
direct selected/group Close includes them where applicable. Hidden collapsed members remain targets.

A Tab whose close stopped offers no separate row: its Close row takes the ordinary close path, as
[close status](native-tab-close-sets.md#close-status) describes.

In a menu with a query row, Up/Down select rows while printable characters,
including Space, edit the query. In other menus, Up/Down or j/k select a row. Home/End select the
first/last row; Enter executes the selected action or opens its submenu. A menu other than the
global menu opened by the pointer, and a submenu opened by a click, starts without a candidate: no row shows the selection
fill, marker or reason until the first navigation or confirmation key reveals one, without
executing. Up and End reveal the last row; Down, Home, Right and Enter reveal the first. A menu or
submenu opened from the keyboard starts on its first row. Keyboard selection reveals its row with the smallest viewport movement. Once the
host and native adapter receive idle motion under global admission or the scoped menu request,
unmodified, button-free motion
moves the provisional menu candidate to an enabled drawn row, using the full-row selection fill
and navigation marker. It never executes or changes the active Workspace or Tab; only a rest on a
cascaded submenu row opens it, as above. Leaving retains the candidate; subsequent arrows continue from it. Disabled rows,
separators and group headings do not move the candidate. Hover preserves the viewport and action token; Enter
requires a successful draw of the current candidate. Without received idle reports there is no hover feedback. A left click on a
drawn row executes it only after a matching release on the same typed source, token, row and painted
rectangle. An availability refresh between the press and the release does not end the click, nor
does a Change machine list's newer reading of what its machines have free: press
and release still count as one click when the row under the pointer is the same action, in the same
place, and enabled both at press and at release. A refresh that moved, removed, disabled or replaced
that row cancels it, as does a release on another row. Keyboard input, focus loss, capture release or a changed target/rectangle cancels a
pending click. The global menu's header X closes it; its Back action returns to its parent. Right
opens a selected submenu; Left or Esc returns to its parent and restores the stable selected action,
anchor and freshly queried availability. Returning requires a fresh successful paint; old child
tokens cannot execute.

Esc at the root or a click outside cancels. Wheel outside the list is inert. Inside it, each notch
contributes three rows to a bounded, viewport-capped stream without wrapping or executing; wheel
movement changes only the viewport and may leave keyboard selection offscreen. Reversal drops the
previous direction's backlog and retains the first new notch. Separators are noninteractive and
consume layout rows, while the global footer counts rows that can run only. Rows scroll within the menu, leaving the
status line visible. The global menu's fixed footer shows the selected row's place among them
(`current/total`, empty when none can run) plus ordered,
atomic key hints styled as key and localized verb. Exit is first; Enter and navigation disappear as
whole items when space runs out. Shared Back or Close actions are shown when they fit. The menu
footer owns routine key discovery, so a normally presented global menu floats no session status.
During geometry recovery, the status chip instead shows one localized, key-free refusal or suspension
notice plus one shared Esc Back or Close hint; it never mixes underlying notice or Machines text.
Outside the global menu, menu width includes the borders, one cell of padding on each side (the left one holds the
navigation marker) and one blank cell after the widest row's content, so no label or chord touches
the right border; labels that exceed the available width truncate on grapheme boundaries with the
theme's ellipsis.
Selection fills the complete inner row and uses the shared navigation-marker track; hover uses the
independent shared pointer state. A menu that replaced the global menu reserves a reason row only
when it has an unavailable action whose reason has words; the global menu ends such a row with its
reason, and a context menu reserves none, so hover never changes row geometry. Each frame derives
its visible window from the current row budget. Keyboard navigation keeps the selected action visible, while a manually scrolled
viewport remains where the user placed it. The successful draw commits the exact first action,
visible action count and selected action for pointer and activation admission; a larger frame fills
available rows without changing selection.
A cancellation or owner unavailability outcome appears once after the menu closes; it does not
duplicate the open menu's footer or geometry-recovery status.
A newly requested global menu that cannot present its title, a row and its exit instruction is refused
with a localized notice. A context menu instead requires its border and at least one action row;
its minimum complete frame is 16 columns by 3 rows.
If an admitted menu later becomes too small, it enters `Suspended`, retains
its source, selection, viewport, parent and anchor, and accepts only its current local exit or return.
Restoring sufficient geometry resumes the same menu incarnation after a fresh successful paint.
Ordinary terminal output continues while the menu captures input.
The underlying pane cursor is hidden during capture;
cancelling restores the ordinary pane projection without changing focus.
Known unavailable actions use the full disabled text style, retaining its modifiers
at every color level. A reason has words only where the menu's locale gives it some, each in one
form, such as `Terminal disconnected`; any other disabled row stays grey without a reason. Selecting
a row reveals its reason when it has one; Enter or clicking keeps the menu open and
cannot confirm or navigate. A fixed reason row leaves the exit instruction and
selection count visible even at the smallest presentable geometry, while a context menu paints
the reason on its bottom edge, where its heading sits on the top one, without adding a row or
footer chrome. While a reason shows, the menu grows to fit it, so it shows whole and is cut only
where the screen is narrower; a reason that does not show adds no width. The global footer omits the Enter action
for a disabled or offscreen selection.
Actions unsupported by the current host are hidden rather than presented as disabled learning
rows; no placeholder or unsupported-host reason row is emitted. Context-relevant
actions whose ordinary prerequisites are unmet remain visible with their owner-derived disabled
reason.

A background publication read, such as the one a `cd` starts, disables no row. A row that leads to a
setup request, such as Move to Project ▸ or Rename on a Project, stays enabled through it; a chosen
one waits for the read to settle, ahead of any further background read, and captures its request
from what the read installed. The Client's own refresh still reports the row busy.

Browsing has no time limit: reading, selection, repainting and disabled activation
do not start an execution timer. Confirming an available action creates one
absolute 30-second deadline. The same deadline bounds target navigation and
handoff; draw and navigation callbacks never renew it. Expiry cancels the
unhanded action without rolling back accepted navigation. Target, origin,
configuration and capture invalidation still cancel browsing. Geometry follows the refusal and
suspension lifecycle above.

Availability projects existing action-owner prerequisites, without a universal
Ready guard. Released pointer capture disables Release pointer capture. Unknown asynchronous prerequisites continue through their original
owners; the menu does not infer Git support, worker reachability or an operation
outcome from read-only machine observations.

The rows that start work have one order and these words wherever they stand, without a line of
explanation:

- **New Workspace** creates a Workspace at once and asks nothing.
- **New Project…** asks for a name and [makes an empty Project](native-workspace-setup.md#an-empty-project).
- **New Branch (Worktree)…** opens the
  [New Branch form](native-worktrees.md#interaction-and-scope).
- **Open Existing Branch ▸** lists the branches there are, and choosing one acts without a form.
- **Open Folder…** runs the existing setup workflow for a folder the person names.

The sidebar's New Workspace row and the global menu hold all five, the first two as a group of their
own. A Project's `+` leaves out New Project…, and its menu holds the same rows above its own. A
Workspace's menu leaves out Open Folder… as well and ends the group with **Add a Repository…** where
its worktrees share one folder and one branch, so that another repository's can join them. The two
rows about branches are listed only where Git is known for their source, and are never disabled for
the lack of it. In a Workspace's own menu that is the folder its row shows: one that stands outside
Git has neither, also where others of its Project stand in a repository, whose branches the
Project's menu and the New Workspace row keep. While no Workspace is open, the New Workspace row, the
global menu and the content area hold New Workspace and New Project… alone.

Each row starts from one Workspace, its source: the Workspace whose menu it is in; for the New
Workspace row, the global menu and the keys the current one; for a Project the current Workspace
where it is in that Project, else the Project's first in canonical order, never a Workspace outside
it. A new Workspace joins the source's Project; an opened folder joins one only where that Project's
menu asked for it. New Workspace is what `Ctrl+b Shift+N` does where the current Workspace is the
source, in the folder and on the machine of its focused Panel, and the row shows that key where it
does the same; from any other source it takes that Workspace's current directory and machine. A
Project whose Workspaces stand in several directories has it as a submenu: one row per directory
spelling on each machine, in sidebar order, each named by its folder name, or by its full path where
folder names on one machine repeat, and followed by its machine's [mark](machines.md#machine-marks)
where that is not this computer. Where there is no source, New Workspace starts in this computer's
home folder: in a Project without a Workspace, whose menu and `+` hold it and Open Folder…, and
while none is open.

Project menus add Rename Project and a separated Ungroup, shown as Rename and Ungroup. Both
target the drawn Project without entering a child. Ungroup removes only
that organization: every member Workspace, terminal, program and identity survives ungrouped, so the
row is not destructive. It never composes Close All with removal.
Explicit Close All compatibility keeps its separate owner. Workbench keeps the immutable capture while ClientView receives only its plain intent.
InputDispatcher retains that capture on the current call stack through the view decision and terminal
mode lease, then submits it only for the same accepted action. A refused or rewritten decision cannot
execute an unrelated capture. The original source, baseline, desired state, focus and deadline remain
intact; execution returns the actual disposition to the same view transition.
Setup retains the current source and focus, checks the original menu deadline at admission, and uses
bounded preparation without timing optional human editing.

Workspace menus lead with Start Agent ▸ while an Agent can start and with the rows that start work,
then contain Move to Project ▸, Change machine ▸ where the TUI reaches saved machines, Rename
Workspace (shown as Rename), [Open Ports & Processes](native-ports-and-processes.md),
[Open Usage](native-usage-page.md) and a separated close section: Close Workspace… (shown as Close)
and, where the Workspace has [worktrees of its own](native-worktrees.md#safe-removal), a destructive
Close and Remove Worktree…, the one Remove entry, which asks first and then closes the Workspace and
deletes them. Start Agent ▸ lists the new-Tab menu's
Agents and its More Agents ▸, fixed when the menu opens; a row starts that Agent in a new Tab of the
addressed Workspace,
which it selects first when another Workspace is current. The row is absent while no Agent is found.
Where the addressed Workspace's new Tabs open on another machine than this computer, Start Agent ▸
is grey and its candidate words say "Agents can’t start on another machine yet", since the list is
this computer's; the [machines](machines.md) document owns the rule.
Open Existing Branch ▸ lists the branches of the repositories in reach of its source, as
`branch_choices` orders them for every Client and as `Ctrl+b Shift+O` lists them for the current
Workspace. Those whose files are on disk while no Workspace has them lead the list under Already on
Disk, and the others follow under Other Branches; without the first group there is no heading. A row
names its branch, or the path of a checkout that is on none, and ends with its state, already open or
the remote that alone has the branch, and then with its repositories where more than one is in reach.
Choosing a branch that is open goes to its Workspace and gives the keyboard to the terminal there, as
making a Workspace does; one that is on disk opens that checkout, and any other makes its worktrees. A query row leads a list of more than twelve rows. Where a repository has more
branches than it named, the last row says so, and a typed text also asks the Server, 200 ms after the
last key, for the branches whose names hold it. Until there is an answer one disabled row reads
Reading branches…; a failed read, a folder outside Git and an empty list leave one that says so.
These rows act on their source without selecting it, and grouping follows
[native-worktrees.md](native-worktrees.md), so an ungrouped Workspace and the worktree it adds land in
one new Project. Move to Project ▸ lists the other Projects in canonical order, then a
separated New Project… and, for a grouped Workspace, Remove from Project. Choices retain exact IDs, including duplicate labels, and a same-named Project shows its name
alone, as in the Sidebar. New Project asks
for one name and atomically creates the Project and moves the Workspace. Organization never selects
a noncurrent Workspace. Change machine ▸ lists where the Workspace can run and moves it, or where
remote nodes run places its new terminals there, as [machines.md](machines.md#change-machine)
describes; a move that succeeds opens the Workspace on its new machine. Empty conditional creation sections publish no orphan separator.

Opening a menu with rows about branches reads what is in reach of its source: the repositories, their
branches and checkouts, and the worktrees the Workspace has as its own. Nothing waits for that read.
Until its answer arrives the rows stand on the last answer the Client keeps for the same source, the
newest for each of up to 16 recent sources, while the source stands where it was read or in a
checkout it describes, and on the sidebar: a row that shows a branch or repositories for the directory
the source stands in proves Git from the first paint and outweighs a kept refusal. A row without them
proves nothing, because a folder outside Git and a detached HEAD both show none. Where nothing proves
Git yet, the rows join when the answer brings them.

Each later opening reads again, while a return from a submenu keeps the answer the menu has. That the
directory is in no repository, or in one Git does not trust, is kept for that exact directory only,
since a folder outside Git may hold a repository below it, and takes the rows out of an open menu as
well. Any other failure is never kept: it leaves what an earlier answer said in place, and the next
opening reads again. A read counts as failed 10 s after the menu opened. Text typed into an open list goes on
over the rows a later answer brings. The global menu and Search keep their rows while they are open;
they read only where nothing says yet whether a repository is there, and list the two rows about
branches once one is known.

A directory change of the first terminal keeps the menu open and reads again, and an answer speaks
only for where it was read. Until the new answer arrives the rows keep an earlier one whose checkout
contains the new directory, so a move inside a checkout changes nothing unless the answer differs; any
other move takes the rows about branches out until Git is known there. The sidebar row cannot decide
this during a move, because it holds its old facts until its own read arrives. A source that is
removed or replaced closes the menu with the localized unavailable notice.

A chosen row acts on what it was listed from. New Branch… also opens without an answer, and its form
then reads for itself. Every change of the rows invalidates old pointer and keyboard draw proofs
before the rebuilt menu accepts input; it never changes the candidate or the selected action's
identity, and a click held on a row it leaves enabled in place completes on release.

Close Workspace… and Project Ungroup ask for authoritative conditional admission through the existing Close or setup owner.
Only definite `confirmation-required` for that conditional kind and captured revision opens a new
complete-draw confirmation; explicit Enter then uses a distinct unconditional request ID. Missing,
stale, unavailable or unknown evidence never means idle and never escalates automatically.
[Scoped Close](native-workspace-close.md) owns Workspace terminal disposal; Project Ungroup's warning
instead explains preservation. Acting on a background target preserves the unrelated current session.

The sidebar's New Workspace row and the Projects' `+` use `MenuTarget::Create` for the global or
exact-Project creation context. Their frame title is New, since each row says what it makes; a Project
entry never carries the Project's name, which would read as adding a Project. Successful asynchronous
composition mints a fresh menu token and requires a new complete draw; late replies cannot reopen
cancelled menus or retarget another episode. The [shell layout](tui-shell-layout.md#quick-creation-controls)
owns the entry geometry and direct Tab-strip create gesture.

The global menu holds existing actions. Its Tab rows are the new-Tab options, New Tab to right, Duplicate Tab, Rename Tab, Next and Previous Tab, moving the current Tab left,
right, to the start or to the end, Select all Tabs, Keep only current Tab selected, Close Tab… and
Close Tabs to the right…, which act on the current Tab and name the selected set where it applies.
Close Tab… is the current-Tab close request that `Ctrl+b x` makes, with that key and its confirmation
rules: the Server decides whether closing asks first, as it does when terminals still run. Its
Panel rows are Back to last focused panel, directional focus, split, move and resize, close, maximize,
Find in terminal and copy mode; its Workspace rows are
the rows that start work, Next and Previous Workspace, Rename, Open Ports & Processes, Open Usage
and Change machine ▸ for the current Workspace, Close Workspace, and while the status line says that
[a closed Workspace left its files](../../../docs/tui/overlays-and-status.md#notices), Reopen
Closed Workspace and Delete the Closed Workspace's Files…; its other rows include
the sidebar toggle, Focus sidebar, the two rows that show or hide the time and the Agent type in
the list, Next and Previous Agent, and Detach. Each configured command
follows as Run configured command · its name, running the same command its key runs. A row whose keyboard action has the same
meaning shows the current binding registry's shortcut and dispatches that same existing
ClientAction. Pane and Tab actions require a focused pane and show the localized
focused-panel-required reason when none is available; Close Tabs to the right… shows the
no-matching-Tabs reason when nothing would close. A Move panel row shows the GUI's reasons for the
same state: no Panel on that side of the focused one, or a maximized Tab. The move admission refuses by that same rule, so an enabled row always moves a Panel,
and a move key the row would not offer moves nothing and shows nothing. The same holds for the
other rows whose action can be a no-op, each sharing one rule with its execution. Maximize needs at
least two Panels in the current Tab and stays enabled while the Tab is maximized, because it then
restores. Back to last focused panel shows that no earlier Panel remains to return to; while focus has
not settled it stays enabled, because only the held step can tell. A Move Tab row applies the
Server's own Tab configuration rule to the current Workspace, and a Tab moves only among Tabs
pinned as it is. Moving left from the first of those Tabs wraps to their end, and moving right from
the last wraps to their start, as the GUI's move backward and forward do, so those rows refuse only a
Tab with none to pass: only one Tab, no other pinned Tab or no other unpinned Tab. `Ctrl+b <` and
`Ctrl+b >` run the Previous and Next rows themselves: a key gives its row's result in every position, group edges included, and stays silent where the row is disabled. Moving to the start or end also shows that an ungrouped Tab
already stands there; a grouped Tab there stays enabled, because the move takes it out of its group. Copy mode shows Terminal disconnected as Clear terminal does,
unless the focused Panel shows a launch failure, which Copy mode then presents. Ordinary confirmed Close retains its compatibility behavior; sidebar
conditional Delete follows the authority admission above. Settings delegates to its existing editor;
checkout deletion, policy editing and custom or plugin-defined menus are outside this surface.

When the carrier is unavailable, the global menu remains independently available; pane and
Tab actions show the focused-panel-required reason. Member menus require a live
carrier. An observed geometry is required even before the first session state arrives.

## Search

Search is the global menu with a filter strip below its query, as the GUI's Search is its window
with one: All, Agents, Workspaces, Actions and Settings. `Ctrl+b /`, the sidebar's Search row and
its `/` key open it on All; `Ctrl+b Space` and `Ctrl+b ?` still open the global menu without a
strip. Search keeps the global menu's box, keys, pointer rules and footer, under the title Search,
and lists neither its own row nor the sidebar's key for it, which the global menu keeps.
Tab and Shift+Tab show the next and the previous filter, going round at either end, and a click on a
label shows its filter; changing the filter keeps the text. A leading `>` shows Actions, and
deleting it shows the filter it left again. While text is typed, each label but All follows its name
with how many of its results can run. Below 60 columns, or where the labels do not fit, the strip
shows the current filter alone between `‹` and `›`, which show the filter before and after it when
clicked.

Before any text, All lists the Agents that wait for the person, the most urgent first, then up to
five results chosen since the Client started under Recent, leaving out the Workspace the person is
in, then Start Agent, New Workspace and Settings under Suggested where Recent does not list them.
Actions lists as the global menu does. Settings lists every setting under its category in the
Settings window's order. Agents lists those that wait first, then the rest in their order;
Workspaces lists the current one first, then those shown most recently, with the candidate on the
second, so Enter goes back.

With text, each word must match a result's name in either language, one of its aliases or its
detail. Results rank by how well they match, then by how urgently an Agent waits, then by how
recently the result was chosen, then by kind, then by the shorter name and then by their own order;
results that cannot run follow the rest. All shows the best result that can run first under Top
hit, then each kind under its name in the strip's order, at most four of each, and a kind with more
ends with a row that shows all of them under its filter. A filter that matched nothing says so and
offers to search everything for the text, with how many results All has for it; All that matched
nothing offers to find the text in the terminal in focus, where one is, and opens that terminal's
find bar with the text. These two rows and Show all change the filter and keep Search open. A
submenu opened from Search starts with the text it matched, without a leading `>`, and returns to
Search under the filter it was opened from.

Search lists every Agent and Workspace the sidebar names, in its order, folded groups included, and
reads them as a visible sidebar does while it is open. An Agent's row starts with its state's
hexagon in the state's color, as its sidebar row does, and shows its title, else its provider; then
the provider where the title names it, its Workspace, and after `@` the machine it runs on where
that is not this computer; it ends with its state in the state's color. A Workspace's row starts
with `▪` for the one the person is in and `▫` for another, shows its name, then its branch, else its
folder, and after `@` the machine its directory is on, and the current one ends with Current.
Wherever a row starts with a mark, every name moves over to line up after it. An Agent waits for the
person while it stops on a prompt, has failed or has finished, in that order. A Workspace the person goes to by any way is the most recent one. A row whose
machine is not connected is grey and ends with Not connected, and Enter still goes there, where the
machine's card shows. Enter on an Agent goes to its Workspace and Tab with its terminal in focus,
and on a Workspace to that Workspace with the panel last in focus there, as a press on the sidebar
row does. Below 60 columns a row keeps its mark and its name, and an Agent its state.

A setting's row shows its name, then its category, or for a setting named after an Agent the group
that names it, and ends with what the setting is set to, except a prompt, which is the person's own
words. Search matches a setting's name in either language, its description, its group and its
category, never its value. Enter opens [Settings](native-settings.md) on that row with the row in
focus, not its control: Search goes to a setting and changes nothing. The footer names what Enter
does to the candidate: Go for an Agent, Switch for a Workspace, Run for an Action, Open for a
setting, Show all, Search or Find; it adds Tab Filter.

## Tab scope and current values

Across these menus, titles, drag hints, Close and Rename tasks, English user copy uses **Tab** and
Chinese uses **标签页**; a group remains **group** / **分组**. Localization changes no semantic action
or target identity.

The Tab menu's frame title names the addressed Tab with the strip's shared display name; a group
menu's title adds the group's Tab count. The group name comes first: a title too wide for the frame
drops the whole “ · Group (N Tabs)” count, and only a name that still overflows truncates at its
end. Each row
states its own scope, including the selected-set count where it applies: selection marks elsewhere
never imply that every action uses them. Its submenus cascade as untitled frames beside their
parent; no scope header, Back button, generic X, footer or selection counter is painted. Left/Esc
or a click on the parent restore the retained parent selection and require a fresh draw, without
writing a color or changing terminal focus.

| Action                                                     | Captured scope                                                                                                                  |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Rename, create to right, move one Tab                      | Addressed Tab, even when other Tabs are selected                                                                                |
| Duplicate, pin/unpin, assign/remove group, direct Close    | Selected canonical set if the target belongs to it; otherwise the addressed Tab                                                 |
| New Tab in group, group rename/color, ungroup, Close group | Entire group containing the addressed Tab, independently of selection marks                                                     |
| Other/trailing Close                                       | Existing close resolver's nonempty set; pinned and selected-set protection and the rightmost-selected boundary remain unchanged |
| Select all or keep only current selected                   | Current Workspace's Client-local marks                                                                                          |

Single-target rows say **Pin** or **Close** in a Tab menu and **Pin Tab** or **Close Tab** in the
global menu; multi-target rows include the selected count.
The global menu's Tab rows address the current Tab. Close N other Tabs… disappears when its exact
set is empty, while the global Close Tabs to the right… stays grey. Disabled rows remain visible, in
the global menu once a search finds them. Counts are `NonZeroUsize` projection facts, never parsed labels or command
targets. The existing coordinator captures and revalidates source, member/group metadata, marks,
focus and action availability before any handoff.
The private Tab target also captures the ordered canonical Tab IDs, pin states and group IDs used
by the scope resolvers. Input, offer and handoff revalidate these exact facts. An append, removal,
same-count ID replacement, reorder, pin or group-membership change retires that menu; reopening
requires a new token and successful draw. An unchanged resolver source survives a revision-only
refresh. This presentation fence does not replace the existing fresh complete-set Close decision.

The color page initially addresses the saved canonical color. Its checked track stays on that
applied color while arrows or received hover move the separate provisional navigation track.
Every option also paints a paired palette chip and localized name; the checked/name tracks remain
meaningful in monochrome. Only explicit activation after an exact successful draw can submit the
existing group update. Browsing, Back, cancellation and reopening never write or replay a color.
Changed scope or checked facts revoke the old row proof without resetting the candidate or
renewing an action deadline. The parent still requires a fresh successful draw after return.

The GUI's group editor already paints checked color radios and palette previews. Its radio keys
apply a value immediately; native menu navigation remains provisional until activation. Both use
canonical group color and the existing update owner; this is not a second shared color model.

## Model and ownership

The user wants to discover and execute existing actions without memorizing chords.

| Record field    | Contract                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inputs          | Drawn stable target, exact context/member/incarnation, projected stable action identity and typed input, current action prerequisites, complete decoded input packet, configuration, monotonic deadline and successful menu draw receipt                                                                                                                                            |
| Data            | One local episode, `Pending`/`Admitted`/`Suspended` presentation phase, independent whole-surface lease and exact row-window proof, `Recovery`/`Continuation`/`ActivationReady` input readiness, retained viewport and selection, owner-derived enabled/disabled/hidden availability, presentation token, frozen confirmed action, parent snapshot and optional exact target member |
| Outputs         | Local capture and drawing; bounded navigation through existing membership owners; at most one action handed to the full ClientView/dispatcher path; localized cancellation or refusal                                                                                                                                                                                               |
| Decisions       | Existing captures, including the native navigator, take priority. The sidebar remains an unchanged underlay. Choosing an action admits navigation; opening does not. Each action retains its original availability policy rather than a universal Ready requirement                                                                                                                 |
| Invariants      | No undrawn or stale activation, no focus on open/cancel, no action on a replacement target, no implicit retry, no input or decision-packet tail reaching a pane; ordinary Close keeps its confirmation; conditional Delete requires exact authority proof or a new reviewed decision                                                                                                |
| Model           | Finite safety machine for capture, drawing, target invalidation, owned and foreign navigation, cancellation, prerequisites and one action transfer                                                                                                                                                                                                                                  |
| Dependencies    | Existing native membership, terminal state, input decoder, hit map, layout, localization and action owners; additive conditional Delete wire actions remain Server-owned; no new dependency or persistent data                                                                                                                                                                      |
| Ownership       | WorkbenchClientUi owns menu admission and target navigation; the deterministic menu owns selection and draw authority; ClientView owns local view decisions; InputDispatcher alone applies shell, mode and layout effects; original operation owners alone execute mutations                                                                                                        |
| Reference scope | Discoverability for current Orchbee actions                                                                                                                                                                                                                                                                                                                                         |

`MenuTarget::Project` carries a `WorkbenchProjectId`, never a label or row index.
Admission freezes the complete canonical Project and, only when its ID matches the
current Workspace's Project, that Workspace/Directory source. Empty Projects and
Projects outside the current Workspace remain valid menu targets: a new Workspace joins the exact
Project when the setup owner admits it. Rename and organization-only Ungroup
likewise target that Project without entering a child.
Rows about worktrees separately freeze the Workspace they start from and its complete source proof.
The same Project and optional context proof must survive confirmation and handoff;
an origin change or a replaced record cancels the episode rather than retargeting it.

All object-entry adapters pass the successfully painted `DrawnMenuSource` Session and
revision. The sidebar owner also checks the current machine and stable focused row.
Right-click, the row's visible action entry and an object-menu key use that same target.
Object keys belong only to explicit sidebar navigation; terminal-owned keys retain
passthrough. The caller retains sidebar focus while the menu captures input and
reconciles a removed row on dismissal. The menu keeps no second sidebar focus state.
The global menu remains independently available.

The [native navigator](native-context-selection.md#capturing-navigator)
consumes menu shortcuts and pointer entries while it owns input. Close it before
opening a menu; a menu may still open the navigator through its ordinary action.

| Project context at opening                                   | Availability and effect                                                                                                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current Workspace belongs to the exact Project               | Existing actions retain their own prerequisites; confirmation offers one action without navigation                                                                           |
| An ungrouped Workspace, a different Project, or no Workspace | Rename and organization-only Ungroup target the exact Project; the rows that start work start from its first Workspace, and without one New Workspace and Open Folder… stand |
| Project or captured Workspace/Directory replaced             | Cancel before confirmation or handoff; never substitute another child                                                                                                        |
| Cancel                                                       | Preserve the native origin and caller-owned sidebar focus                                                                                                                    |

## Transitions and cancellation

| State / event                                    | Guard and result                                                                                                                                                        |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hidden → Pending                                 | Stable drawn source, no genuine capture or pending gesture; freeze target and current origin, capture opening packet                                                    |
| Pending → Admitted                               | A complete draw reports the exact token, first action, visible action count and selected action                                                                         |
| Pending → geometry blocked                       | Refuse the new surface, show one localized notice and transfer no action                                                                                                |
| Admitted → Suspended                             | A later evaluated geometry block revokes draw authority but retains source, selection, viewport, parent and anchor                                                      |
| Suspended → Admitted                             | The same incarnation completes a fresh exact draw                                                                                                                       |
| Admitted → keyboard select                       | Move selection, enable cursor-follow, mint a token and require redraw                                                                                                   |
| Admitted → wheel viewport                        | Move only the retained viewport, disable cursor-follow, mint a token and require redraw; selection is unchanged                                                         |
| Admitted → same-surface revision                 | Preserve the whole-surface lease, revoke only exact row authority and publish `Continuation` while selection, viewport, labels or availability await a matching redraw  |
| Admitted → covered or not painted                | Mint a new token, revoke both the exact row proof and whole-surface lease, and retain ownership as `Recovery` until a fresh complete draw                               |
| Open → availability change                       | Refresh owner-derived reasons and revoke the previous token until redrawn; a known unavailable row cannot authorize confirmation                                        |
| Open → disabled activation                       | Keep selection and capture, reveal the reason, and transfer no action or navigation                                                                                     |
| Open → time passage                              | Retain browsing and capture without creating an execution deadline                                                                                                      |
| Admitted → confirm                               | Complete input, exact current draw and an available selected row; freeze one action and prerequisite state, mint one absolute 30-second execution deadline              |
| Confirmed → navigation                           | Distinguish AlreadyExact, owned Context generation, owned Tab generation and admitted local focus; never infer admission from a no-op                                   |
| Navigation → handoff                             | Only the owned prepare/apply result authorizes advancement; exact target still exists, source and prerequisites match; the original action decides availability         |
| Handoff                                          | Remove the one-shot intent before applying the full ClientView transition and dispatcher effects; no retries                                                            |
| Cancel / execution timeout / unavailable         | Revoke the unhanded intent; accepted navigation is not rolled back, and no action executes                                                                              |
| Source / configuration / covering capture change | Revoke the unhanded episode; a foreign navigation retains its own semantics and cannot complete the menu intent. Resize follows the retained presentation states above. |

Presentation tokens bind the episode, exact semantic target, keyboard selection and viewport revision. An
availability refresh mints a token of the same lineage, because it leaves the rows, their copy, the
selection and the viewport unchanged, and so does a Change machine list's newer reading, which
changes what a row says of its machine, never which machine it names or where it stands; every
other revision starts a new lineage. Lineage serves only
a held click; hover, rest, wheel and keyboard input still require the exact current token. The
whole-surface lease separately proves that this owner occupied the latest frame; the successful
receipt additionally records the exact painted window. `Recovery` accepts only local Esc, including
Esc returning from a retained child. `Continuation` admits repeated navigation while a normal
same-surface revision awaits exact redraw. `ActivationReady` additionally requires the current
selected action inside that exact window. None of these proofs binds ordinary pane output
sequences. Output may repaint the underlay without cancelling a menu. A new incarnation, removed
target, changed structural source or conflicting capture revokes the episode. Resize immediately
revokes both presentation proofs; an evaluated size failure then refuses `Pending` or suspends an
already admitted incarnation.
The renderer completes geometry for every cascade frame, row and required-exit-hint admission before
mutating the candidate buffer or hit map. `NotPresented` paints nothing and publishes neither menu targets nor a modal
pointer backdrop.

Hover updates only the Client-local provisional menu candidate. Only an exact enabled typed row
from the last published frame may do so; the coordinator revalidates source plus token before
delegating to the menu owner. The exact painted row-window proof remains available for successive
motion reports in one packet, while keyboard confirmation requires its selected row to match the
current candidate. Hover preserves viewport, token, availability, native navigation and execution
deadline; stationary-pointer reconciliation never moves the candidate. Matching release emits the
typed activation intent; the coordinator revalidates its source and the menu owner its token, which
is the current one or, when only availability or a machine list's reading changed since the press,
the token of the draw still on screen, and in both cases the row must be enabled now. Keyboard selection and availability
changes mint a new token and require a new draw. The pointer owns one rest timer for submenu
opening and parent return; when it fires, the coordinator revalidates the painted source and token
and the menu owner opens only a cascaded submenu row, through the same confirmation as a click. The
global menu's replacing new-Tab submenu still opens only on a click or key.
Pane reconciliation cancels underlying gestures while preserving the top ActionMenu owner's
painted hover and press across idle and draw boundaries. A matching release still requires the
same target, token, exposure and geometry; a covering owner or invalidated hit map revokes it. A
frame that paints the pressed row again under a refreshed token of the same lineage, with the same
rectangle, enablement and exposure, carries the press over to that token; any other difference
cancels it.

Global pointer capability remains Session-owned. After the lifecycle completely establishes
global `ButtonOnly` (`1003l`, then `1002h` and `1006h`), the endpoint performs one ordered
`DECRQM ?1003$p` probe with a DA1 sentinel. Only an exact Reset reply (`DECRPM ?1003;2$y`) before
the deadline admits `AnyMotion`; Set, unavailable, DA1-first, a 300 ms timeout, late and duplicate
outcomes never publish global admission and never trigger a second probe. `Unknown` and `Unavailable` remain
globally `ButtonOnly`, where click, drag and wheel continue and idle hover is absent. An admitted
upgrade writes `1002l` before `1003h` and publishes `AnyMotion` only after the complete mode write
succeeds. Release and restoration clear `1003`, `1006` and `1002`; re-arm reuses the settled
capability. While capture is already armed, an action menu without global admission requests
`MenuMotion`: `1002h`, then `1003h`, retaining the button fallback and `1006`. The request admits
actual received motion only for the capturing menu and does not change the global probe result.
Every close, handoff or source invalidation restores `1003l`, then `1002h`; an independently admitted
global upgrade instead remains active. Failed mode writes publish no lease and require full
lifecycle cleanup. Released capture stays released even when the keyboard opens a menu. Menu capture swallows
motion and decision tails instead of sending them to an embedded program; pane tracking and any
pre-existing gesture retain their original ownership outside it.

Object-entry admission checks the Session and Workbench revision of the successfully painted
hit map before freezing live records. Workspace and current-context proofs retain the
exact Workspace and primary Directory, including Worker and path; Tab proofs retain
the full projected record. Owned navigation candidates and the final selected target
must match these proofs. An unchanged ID cannot authorize a replaced source.
Context Refresh and Tab attachment generations have separate typed navigation keys;
equal numeric values cannot settle each other's menu intent.

The opening right press precedes ordinary pointer focus/selection. Its matching
release remains captured after cancellation or handoff. The entire decoded decision
packet, including fragmented sequences and paste, remains captured after the menu
closes. Pointer release and maximize verify their frozen prerequisite before handoff.
Every menu close or handoff also captures already-polled input until a fresh frame
publishes. A pre-existing pane press, selection, link, divider drag, pending focus or queued wheel
stream refuses menu admission and remains with its original owner.
Arming a prefix alone preserves a divider drag until the action is chosen; a chosen
non-menu action retains its original cancellation behavior.
Focus loss or a genuinely new matching press expires an unreported opening release,
so it cannot swallow a later program-owned release.

Directory configuration exposes the same pure refusal query used by its setup
owner. Exact frozen Workspace/Directory records support a definite configured
refusal for non-current targets without navigating to inspect them. Admission is
queried again before keyboard or pointer confirmation and before handoff. An
availability change invalidates the draw token; target/source invalidation still
closes the episode under the existing rules.

## Correctness and verification

Run `cargo test --locked -p orchbee --all-targets --all-features`. This workflow has no separate TLA
model. Shared identity, ownership and commit protocols retain their separately registered core
models.

An anchored sidebar menu retains the full covered row rectangle for placement while suppressing its underlying input targets.
