# TUI shell layout

## Scope and ownership

The native Client shell divides the host area into a top strip, a content region, an optional side
panel, a pane area with shared boundaries, and an on-demand floating status chip. This reference documents the
concrete regions, thresholds, and degradation order that `docs/tui/layout.md` requires the owning
application to declare. It owns the layout projection only: colors, glyphs, and frame style belong
to the theme surface, overlay contents belong to their surface renderers, and terminal cell drawing
belongs to `terminal_cells`.

Shortcut discovery belongs to the [global action menu](native-action-menus.md): its rows show effective bindings from the per-Client registry, and its search also finds the keys that work only inside a mode. There is no separate shortcut-help overlay. Shell hints receive the effective prefix and action labels selected by `Bindings::shell_bindings`; their placeholder substitution retains the original ordering and unbound text.

The projection is pure. `tui_layout::project_shell_areas` computes every region from the current
frame rectangle and the sidebar surface (including its preferred width) the view asks for; `tui_shell` computes the terminal
geometry from the same two functions (`project_shell_areas` then `native_terminal_area`), so the drawn
content area and the wire geometry can never diverge. No render code mutates business state, clocks,
or I/O, and no layout value is cached across frames.

## Reusable controls and modal composition

This application keeps reusable terminal controls and recurring composition private to the
application until a real cross-package consumer exists.

The modal composition owns pure geometry, frame-local key labels and cursor placement, shared
action and close painting, and exact pointer projection and publication. Each feature renderer owns
its localized content, typed token and `HitTarget`, availability reason, presentation phase, effect,
and draw receipt. The shared module never imports a feature-specific state or token.

Form and confirmation `ModalAction` values supply their effective bindings to `ActionSpec`'s
optional shortcut slot. It measures and paints the subdued key inside the button's block, or inside its brackets where
the theme has no color. Dialog
footers carry only their right-aligned buttons; editing keys such as Backspace and Ctrl+u are
conventions and never get a hint row, and only pickers keep a hint row. Settings adopts the same
rule for Close, Back and its child decisions. The complete `[x]` paint also registers its exact
typed dismissal target for backdrop gestures.

The modal's `paint_modal_frame` paints the task title once on the frame's top edge, beside the
frame-borne close control described by [frame
chrome](../../../docs/tui/overlays-and-status.md#frame-chrome). Its `title_line`, `description_line`
and `status_line` project the [overlay
hierarchy](../../../docs/tui/overlays-and-status.md#content-hierarchy) inside the body: bold section
headings, secondary context and field help, primary labels and values, and status color confined to
its glyph. A single-field rename has no label or context line; multi-field forms keep a label above
each field and separate their field pairs with one blank row. Confirmations retain primary target and consequence text. Settings
keeps its title on the frame, with a bold category and secondary position inside. Existing shared
row and action controls continue to own selection, availability, hover, press and focus cues.

Dialogs resolve through `tui_render::modal::dialog`: a `Dialog` lists semantic rows in the fixed
order of [dialog anatomy](../../../docs/tui/overlays-and-status.md), and `dialog_layout` sizes it by
[dialog size](../../../docs/tui/layout.md#dialog-size) (narrow 40–56 and medium 48–72 content
columns, outer width = content + 6) and centers it in the whole window. A command that is the only
recovery may widen it up to 88 columns. Each sentence starts on its own line and wraps to at most
two lines. Small windows follow [dialogs in small
windows](../../../docs/tui/layout.md#dialogs-in-small-windows): the margin goes first, then width
and height degrade separately, and a dialog below its minimum is refused with a status notice.
`paint_dialog` paints the frame, title, `[x]`, rows and footer and records every hit target; owners
paint field values with `paint_field`, which uses the `surface-field` band where the theme has one
and brackets otherwise. Settings remains a wide reference surface.

All modal geometry, including complete hints, actions, fields, and the fixed three-cell close action,
must be admitted before `start_modal`, frame mutation, cursor placement, or hit publication. A refused
surface returns an empty or `NotPresented` receipt with zero frame and hit-map mutation. An admitted
control uses the same exact rectangle for pointer projection, paint, and publication. Existing
feature-local preparation and test seams, including panel close's `render_prepared`, stay with their
feature owners so tests can verify both domain preparation and the shared composition without moving
business behavior into the renderer.

## Viewport tiers

Width and height are classified independently and the lower tier wins, except that a width below
60 columns is Mobile at any height that is not TooSmall.

| Tier     | Width tier (columns) | Height tier (rows) |
| -------- | -------------------- | ------------------ |
| Full     | >= 100               | >= 24              |
| Compact  | 60..=99              | 12..=23            |
| Minimal  | >= 60                | 5..=11             |
| Mobile   | 20..=59              | >= 5               |
| TooSmall | < 20                 | < 5                |

`ViewportTier::from_size(columns, rows)` in `tui_layout` is the single classifier. Chrome row and
column counts per tier:

| Chrome       | Full                                  | Compact                                                                       | Minimal        | Mobile                                                                      | TooSmall      |
| ------------ | ------------------------------------- | ----------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------- | ------------- |
| Top strip    | 1 row (tabs)                          | 1 row (tabs)                                                                  | none           | [Tab bar](#mobile-tab-bar): 3 rows at >= 24 rows, 1 row at >= 12, else none | none          |
| Status       | chip, last row                        | chip, last row                                                                | chip, last row | chip, last row; on the list screen the row above Settings                   | full last row |
| Side panel   | docked, bounded preference            | docked while content keeps 60 columns, else overlay, bounded preference, left | hidden         | [list screen](#mobile-sidebar-list) over the window, on demand              | hidden        |
| Panel chrome | split/maximized frame and leaf titles | split/maximized frame and leaf titles                                         | not drawn      | not drawn                                                                   | not drawn     |
| Content      | remainder                             | remainder                                                                     | remainder      | remainder                                                                   | notice only   |

At TooSmall the Client paints one localized too-small notice and the status line, nothing else, and
resumes normal rendering when the host grows. The sidebar surface the view requests is an intent;
`project_shell_areas` translates it per tier (`Docked` and `Overlay` both mean visible: docked at
Full; at Compact a docked intent stays docked while the content keeps the 60-column Compact minimum
beside the effective sidebar, and becomes an overlay otherwise; at Mobile an overlay intent becomes
the list screen and a docked intent hides; hidden at Minimal), so the rendered chrome and the wire
geometry agree without the caller knowing the tier. Hosts at least as wide as the default sidebar
plus that minimum (90 columns) are wide and show the sidebar by default; narrower hosts open it only
as an explicitly requested overlay, or below 60 columns as the list screen.

When directory input is supported, the sidebar fixes two action rows at the top: `New Workspace` and
`Search` as filled blocks, or `[ New Workspace ]` and `[ Search ]` in monochrome and
NO_COLOR (`新建工作区` and `搜索` in Chinese). The first row starts at the sidebar's
top edge and ends with the [sidebar toggle](#sidebar-toggle-and-help), as the Settings row ends
with Help. The action extent is
both the visible affordance and the exact pointer target; the unused row remainder stays ordinary
chrome. Hover and press change only the action surface. These rows and the bottom Settings action
remain outside the scrolling navigation tree. Projects in their canonical
display order and their children follow, then the Workspaces outside any Project under a localized
Recents heading (`Workspaces`; `工作区` in Chinese), always last. Headings show no member count; only the
label truncates. Optional Projects group
ordinary and Git-worktree-backed Workspaces as peers. Agents appear directly under
each Workspace, with independent lists expanded by default. Configuration still owns item row height, gap and token styles.

Fallback chrome without projected navigation rows never invents a legacy Workspace row. When
`sidebar_navigation_rows` is empty and no Workspace creation preview exists, the sidebar
omits Session, terminal-status, Business, Projects and Workspaces placeholders. New Workspace,
Search and Settings keep their complete existing targets and footer geometry. A creation preview
retains its pending row.
The no-Workspace main content holds the two ways to start and nothing else: New Workspace with its
key and New Project…, as [actions](../../../docs/tui/components.md#action-controls) in its first
rows, where a terminal's text would begin. They have no Terminal title, heading or explanation, the
status line repeats neither, and a host without directory input has none. Fixed actions and effective
keyboard routes remain available. Global actions retain
`Ctrl+b Space` at every presentable tier, with no permanent Actions button. An empty canonical Workspace
keeps its localized directory and Tab creation guidance. The first workbench row remains available
to authored guidance or terminal content; no PTY geometry is reserved.

Fixed-action shortcut hints end at the sidebar divider, or two blank cells before the sidebar
toggle on the first row, with at least two blank cells after the button. A hint that cannot fit in
full is omitted; its cells are outside
the button's pointer target. The Settings action leads the sidebar's last row without a shortcut
hint; the [Update control](#update-control), while it is offered, and the
[Help control](#sidebar-toggle-and-help) end it, and at every
size the list runs directly down to it with no divider, hint or blank row between them. The
prefix status teaches the sidebar-focus binding as `Tab` sidebar; while sidebar navigation
owns the keyboard, the floating status shows its Back binding. The default focus switch
is `Ctrl+b Tab`, with the previous
`Ctrl+b Shift+B` alias retained. Repeating the focus switch returns to the terminal without activating
a Workspace. Blank sidebar cells do not change focus; the explicit binding and row controls own it.

Hosts shorter than 24 rows omit the spacer after the actions. The unified window fits
complete rows where possible and clips an oversized row to the available body. Keyboard
focus, or the visible current Agent with its Context as fallback, determines focus reveal.
The list has no heading: Project and Recents headings name its groups. Paint and pointer
regions use the same final rectangles; tree disclosure never changes terminal content geometry.

A blank row normally separates the fixed actions from the first group. When canonical rows
are available, the list omits repeated application branding and ordinary session status.
An empty navigation tree leaves the space below the actions blank until rows or a creation preview arrive.
Both sidebar presentations keep one right padding cell, with no outer top or left padding: the
first fixed-action row shares the Tab strip's row. Row surfaces, the footer
divider and fixed-action shortcut hints continue through the right padding cell to the sidebar
divider; pointer targets keep the list's own columns. The list reaches the row directly above
Settings whether or not it fits.

While the list overflows, the right padding cell beside each list line carries the Panels'
[scrollbar](native-terminal-viewport.md#scrollbar-interaction) on the chrome surface: a `┃` thumb
(`#` in ASCII) in `accent-focus` while the sidebar owns the keyboard, otherwise `text-secondary`,
over a `│` track (`|`) in `frame-unfocused`. The thumb counts list rows, headings and Context rows
included: its length is the window's share of the list and its position the window's top row. A
list that fits leaves the column to row surfaces and shows no scrollbar. A primary press on the
thumb grabs it where pressed; on the track it centers the thumb on that row and scrolls at once.
Dragging moves the list with the thumb, and release ends the drag. The wheel there scrolls as it
does over the list. Like a wheel scroll, the thumb stops the window following focus until the next
keyboard move; it never moves keyboard focus or leaves sidebar navigation. Keyboard input, host
focus loss, a modal overlay, the open picker, and a frame that paints another extent
or no scrollbar each end the drag.

While the window opens inside a Workspace's Agent rows, that Workspace's row stays at the top of the
list, as the GUI's sticky heading does, so the list always names whose Agents it shows. It takes its
own lines out of the window rather than covering an Agent, so a current Agent the window follows
never sits beneath it, and it acts as the Workspace's row does. A list too low to keep more than
half its lines for the window pins nothing.

The tree shape comes from shared columns. Project, Recents and Workspace rows keep a one-cell
navigation marker at the list's left edge, followed at the next column by their identity: headings
use a regular-weight muted label and Workspaces a primary-text name. Workspace rows have no
leading state column, so their names align with the group headings, and their surface starts at
the list's left edge. Agent rows place a one-cell vertical guide (`│`; ASCII `|`) under the first
cell of the Workspace name, then a one-cell chrome gap, one cell of leading row padding, their
state glyph and a navigation-marker cell, so Agent titles start six cells from the edge. The guide
spans all Agent lines, including configured continuations and gaps between siblings, and ends with
the last child. It has no horizontal branches or corners and never crosses the Workspace's second
line or the gap before its first Agent. Guides use the low-contrast `frame-guide` role on chrome;
beside the current Agent's lines the guide turns heavy (`┃`; ASCII `#`) in `text-primary`. An
Agent row's surface starts one cell before its state glyph, so hover, press and navigation fills
include that blank padding while leaving the guide and its adjacent chrome gap unfilled. Eligible disclosures follow the displayed first-line identity.
The default layout gives a Workspace two lines: its name, then its location with its Git counts at
the end. The lines its uncommitted changes add (`+N`) and remove (`−N` or ASCII `-N`) use
`status-success` and `status-error`. Their signs distinguish them in Monochrome. The nonzero counts
are right-aligned in that order at the end of their configured line, and the other text on that line
truncates first. The location is the Workspace's Git branch, even where it repeats the Workspace name,
or without one its folder's name. Where the folder holds worktrees of several repositories, the
location names these, joined by `·`: after the branch they share where that is not the Workspace's
name, or each as `repository: branch` where their branches differ. The counts are then their sums. A location never shows a whole
directory: the folder reads as its last name, such as `Desktop`, a local home folder itself as `~`,
and only a drive or file-system root keeps its own spelling. The folder is the first
terminal's current directory, otherwise the Workspace's own directory; see
[automatic Workspace names](native-location-labels.md#automatic-workspace-names). The branch is
that directory's, so a Workspace whose first terminal stands in a folder outside any repository,
such as the folder holding its Worktree checkouts, names that folder even when its own checkout is
a repository; a Git read that fails or has not answered also leaves the folder.
Continuation lines, the location included, use the whole primary track whether or not the identity
line reserves a disclosure. A branch and a folder's name truncate at the end.
Every configured line keeps its place while its values are unknown, so a row never changes height
as its metadata arrives. Branch
and custom continuation rows align with the Workspace name. A configured `state_icon` paints nothing
on a Workspace row.
A Workspace on another machine than this computer ends its first line with that machine's mark
(see [Sidebar navigation model](#sidebar-navigation-model)) and leads with the globe `⊕` (ASCII
`=`), in `text-primary` while current and otherwise in the disclosure's role, where this
computer's Workspace shows its disclosure or its `▫`; under the pointer
or keyboard focus a Workspace with Agents shows its disclosure there instead. While that machine is
disconnected, in any state but online or a first connection in progress, the lead turns `⊘` (ASCII
`!`) in `status-warning`, its second line ends with Disconnected in `status-warning` in place of the
Git counts, which are unknown then, and the rest of the row reads `text-muted`; the mark keeps its
color. Under the pointer a Workspace's close control takes the mark's place, and the name keeps
the cells of the wider of the two, so it never moves when close appears. Project and Recents labels use regular-weight muted text, quieter than the metadata under them,
and secondary text on a hover, press, current or related fill; Workspace names use primary text
and descriptive metadata uses secondary text.
Each Workspace with Agents folds them away on its own, independent of its siblings, and starts
expanded from its first Agent on (see [Sidebar Agent discovery](#sidebar-agent-discovery)). While
folded, a status line follows its configured lines: the states of its Agents from the complete
physical Agent checkpoint, most urgent first (Blocked, Error, Done, Working, Idle, Unknown), one
cell apart. Every Agent shows: glyphs the line cannot hold wrap onto further lines beneath it in the
same order. The status line is part of the Workspace's row and offers nothing of its own: a press
there selects the Workspace, the secondary button opens the Workspace's menu, and the wheel scrolls
the sidebar. Eligible Project
create controls are revealed with the row's other controls, right-aligned, with no overflow-menu slot after them. At 52 columns
and above they use a localized Create action; narrower sidebars use the fixed three-cell `[+]` icon
action. Project and Workspace rows never paint or publish an ellipsis button, including during
hover or keyboard navigation. Secondary click and the existing keyboard menu route open their exact
context menu. Ineligible create controls reserve no space and publish no hit regions.
Current-site Workspace rows reveal a three-cell `[x]` close icon action flush with the row's
trailing edge on the identity line while the row or one of its controls is hovered or pressed. It
replaces that line's Git counts. The identity always leaves four cells for it, so
it truncates the same at rest and under the pointer, and nothing shifts. It uses secondary
text on the row surface, turns `accent-destructive` on its own hover or press, and requests the
existing Close Workspace confirmation. Remote-machine, other-site and Agent rows never
reveal it, and the context menu and keyboard close routes remain available.
Hover or press on a disclosure, Create or close control also keeps its complete parent row hovered; the
control retains its own local pressed feedback. Internal row padding and external group separators
keep their existing owners. Agent rows carry no ordinal. An Agent row is one line: what names the
Agent, over the whole line;
[Agent navigation](native-agent-navigation.md#sidebar-display-identity) owns what names it, and the
state glyph carries state. At its end, against the row's trailing edge, the row shows what the person
chose for all rows, as in the desktop window: how long the Agent has
[been in its state](../../web/docs/project-workspace.md), then the shortest name for the Agent, the
command people type for it (`12m claude`). Both are off at first. The name gives way first: it
truncates at its end, but keeps at least six cells, three wide characters, before its ellipsis and two
blank cells after it, so on a narrower row the time goes, then the Agent's name. An Agent that
nothing but its product names shows that name whole as its title and not again at the end. The time
shows while the Agent works or waits and after it finished or failed, from its second minute on, by
this computer's clock, and the screen says it again at least every 20 seconds.
Project and Recents groups reserve at least one blank row
after preceding items; configured gaps can widen it. A Project's first Workspace sits directly
under its heading. An unfolded Project without a Workspace has one row there, `New Workspace`, in
muted text after the create glyph; it makes the Project's first one, as
[creation](#quick-creation-controls) sets out. The default Workspace gap is zero rows. These external separators retain the chrome
background and an inert list-surface target; hover, press, current and navigation surfaces never
include them. Only the gap between Agent siblings stays inside the following Agent row so its trunk continues.
Current Workspace entries retain their exact targets and neutral full-width `surface-current`
while typing. Agent rows take no current fill: the current Workspace's fill sits directly above
them, and a second one would join the two into one block. The current Agent shows the guide's heavy
stretch, a solid state glyph and a bold `text-primary` title, and what stands at its end is
`text-secondary`; every other Agent row is `text-muted`, and its title rises to `text-primary` under
the pointer.
When the Agents are folded away, the Workspace keeps the current fill. A
noncurrent Workspace receives the quieter `surface-related` background while one of its Agents
owns provisional keyboard navigation, so that tint never reads as current. Direct press, navigation and hover feedback on the Workspace takes precedence over its
current and related backgrounds. This presentation never activates or focuses a second target.
Unknown or reduced-color hosts, including `terminal-native` and Monochrome, leave the related fill
empty; the guide then connects the navigated Agent to its Workspace. Project and Recents headings are
never current or related, even while folded around the current Workspace. A pointer folds them only
through the disclosure glyph; a click elsewhere on the heading does nothing. Their row takes no
hover or press fill, because their first Workspace sits directly beneath them: pointer presence
on the heading raises the disclosure glyph to `text-primary` instead, and the glyph itself never
takes a hover or press fill. A Workspace with Agents keeps its
whole-row hover and click; pointer presence on that row also raises its disclosure glyph to
`text-primary`, as it does on headings. Keyboard navigation keeps its
selection surface, and Enter still toggles the focused heading.
The same continuous rectangle includes the name, branch, configured metadata and
identity continuations, including their gutters and trailing space. It stops at the entry's own
last line, excluding separators, group headings and neighboring entries.
Keyboard focus uses the theme navigation marker in the separate track and `surface-selection` across
the focused entry. Named palettes retain secondary metadata colors; host-relative text uses the
surface's paired foreground. Explicit token colors and emphasis retain their authority. The fill
alone marks the current Workspace in the named themes: its name keeps its normal weight and no
marker is added. Terminal-native also underlines the complete current row over its ANSI gray fill.
Where no fill can show, because quantization collapses it onto chrome or the host is Monochrome, the
current row is underlined instead. While keyboard navigation or the pointer is on the current row, its
selection or hover surface replaces the current fill until it leaves; Agent state glyphs remain in
their own cells. Agent continuations retain the same whole-row surface as their identity.
Project, Recents and eligible Context disclosure use one glyph (`▾`/`▸`, with `v`/`>` ASCII fallbacks) after
one blank cell following the displayed first-line identity. Text measurement and painting reserve
these two cells on the identity line before truncation, using display width for wide glyphs; other
lines never reserve them. Identity starts stay fixed.
Disclosure always shows on Project, Recents and Workspace-with-Agents rows, expanded or folded, so
every foldable row reads as one at rest. Create appears only while the row or one of its controls is
hovered or pressed, or the row has keyboard focus. A resting row publishes no target for a hidden
control. Each revealed child is
recorded before its row, and pointer projection uses that same exposure so hover and press
survive the reveal frame. Only the painted glyph cell publishes a disclosure target, excluding
leading gaps and continuations.
If the identity area cannot fit text, a separator and the glyph, disclosure is omitted and its
existing keyboard route remains available.
Project and Workspace primary rows support primary-button dragging; disclosure and Create remain
independent controls. The Recents heading is neither a drag source nor a drop destination. Movement of two columns or one row latches a drag, even if the pointer returns
to its origin. While dragging, the held entry moves to its destination in the list itself, across
Projects too, and the other rows close up around it. Nothing dims: a held Workspace takes the
current fill where it now stands, in place of the displayed Workspace, and its Agent rows and
disclosure fold away until the drag ends; a held Project keeps its look. The localized status names
the actual before/after/into result. On a Workspace entry, its Agent rows
included, the pointer places the held Workspace before that entry from the entry's upper half and
after it from the lower half; on a one-line entry the side away from the held entry decides.
Grouping follows the destination Workspace. A Project heading with no other Workspace shown under it
takes the Workspace in; otherwise the heading is the Project's top edge: from above the Workspace
becomes its first, from below it follows the Workspace shown just above the heading. Projects
reorder on other Project headers as complete groups, by the same one-line rule. The held entry, gaps
and rows that are no entry keep the shown destination, so a pointer resting where the move put the
entry never makes it oscillate. During a Project drag, every free row below the list accepts a drop,
and one sidebar action row names it, a blank row below the last group when there is room: End of
Projects appends the Project. It shows hovered while the pointer is on the free rows. During a
Project drag the list's end keeps that row free, even where the last row would fill the bottom line,
so the wheel and a hold on the bottom row both reach it. A Workspace
drag shows no such row: its free rows keep the shown destination, and a Workspace leaves its Project
by landing on a Workspace row in Recents. Outside the list, and on a
destination that changes nothing, the canonical order shows; an invalid destination keeps the shown
one. The window keeps its top row index while rows move under the pointer. Holding on the list's
top or bottom row, or past it in the list's columns, scrolls toward that edge at most once every
120 ms through the existing bounded list-scroll owner, until the list reaches that end; wheel
remains local; either scroll moves the destination to the row then under the pointer. A report that
arrives before the frame painting a step, such as the held report a terminal repeats in the same
cell, keeps the drag, and that frame resolves it; a release in between submits the move shown.

Until movement latches a drag, the press is a click on its row: only that row's painted target, the
Sidebar catalog and surface decide its release, so a background refresh or another Client's unrelated
commit and repaint never cancel it. A press read together with the motion onto the row lands before
the frame that reveals the row's close control; that frame recognizes the pressed row and its
pointer reveal keeps the click, as [mouse input](native-mouse-input.md#region-map) describes, while
a release on the revealed control resolves to the control and activates nothing. A drag latches
against the canonical source painted at that moment.
The live order stays local to this Client until the matching plain primary release, which submits
exactly the move shown; no motion reaches the Server, so other Clients never see an intermediate
order and a cancelled drag has nothing to undo. Escape, a release outside the list, loss of
focus/capture, resize, an occluding overlay, or changed canonical source cancels it and restores the
canonical order; a refresh still in flight does not, and the drop rechecks the source. Cleanup
consumes the late release without selecting another row or entering a terminal. Successful scroll
redraws preserve the gesture while retaining the same source identities. Each frame paints the
drag's order before it records its targets, so a destination always resolves against the rows on
screen. One `navigation.configure` changes
membership/order through the existing serialized setup and known-receipt recovery lane; current
terminal and keyboard focus remain unchanged. No operation is automatically rebased or resubmitted.
When the person ends a Workspace drag, by a release anywhere or Escape, that Workspace becomes
current through the ordinary sidebar selection, as a click on it would, and the sidebar keeps its
fill until the switch settles. The sidebar stays open. Other endings leave the displayed Workspace
current.

An admitted drop immediately displays its reversible order through the active Client navigation
projection, which takes over from the drag's order before the next frame, so a release never shows
the old order in between. The setup lane still owns canonical confirmation, refusal, unknown outcomes and recovery;
the independent metadata/Git polling interval never delays this local feedback or confirmed handoff.

In sidebar keyboard navigation, Ctrl+Up and Ctrl+Down move the focused Project, or move a Workspace
within its current Project or Recents list. The existing row-menu binding retains grouping commands
and shares the same stable target proof as secondary click. These local bindings appear as
sidebar key rows in the action menu's search; the gesture does not add a separate shortcut system.

At Full and Compact tiers, the top strip contains Tabs, their close and creation controls,
and the hidden sidebar's [toggle](#sidebar-toggle-and-help) when needed. It rests on
`surface-strip`, one step lighter than the terminal in named themes and derived from the
observed host colors under System, so a bare pane
below it stays distinct. Each Tab leads with the state glyph
of the Agent the current machine observation places in it; a
collapsed group carries its members' most urgent state. While the sidebar is hidden, the attached
machine alone stays observed for this purpose. Summaries stay in the sidebar.
Global actions are available through `Ctrl+b Space` and configured menu bindings. Every platform
projects the same canonical navigation rows; the retired context breadcrumb is not a separate
platform layout.
Active Tabs use padding, `surface-current` and bold identity without a marker; checked Tabs use
`surface-selection` at the same width.
Compact Tabs show their labels without ordinal prefixes; navigation lists retain keyboard positions.
In split view the shared outer frame has no duplicate generic title. Its base
style is neutral; the existing boundary segments around the focused leaf use the
focused frame role, alongside that leaf's accented title. No extra border cells
are added around leaves and divider rectangles stay unchanged. Divider
ends update the existing outer boundary's junction glyphs, leaving no half-cell
gap and preserving the frame's corner style. A hovered or dragged divider takes the bold focused
frame role without filling the canvas. A single pane is bare: no frame and no title, so its terminal
fills the panel and moves inward when the first split appears. Maximization keeps the outer frame and titles
the maximized pane on its top line, with a localized badge naming how many panes maximization hides. Each pane
reserves one right chrome column for its [history scrollbar](native-terminal-viewport.md#scrollbar-interaction).
The column stays reserved when history is empty or pending, so output never changes PTY width.
It is disjoint from the content, title and split-divider hit regions. A one-column pane omits
the gutter; a track shorter than two rows has no thumb. Split leaves and maximized Panels use the same
content-width deduction in native geometry, drawing, input coordinates and layout queries.
Leaf titles sit on the frame or divider line above each leaf, after one rule cell, so they take no
terminal row. They name the Panel as [Panel labels](native-panel-labels.md#client-projection)
describe, whichever of its terminals it shows; a shown child names itself on its
[drawer](#child-terminal-drawer). While the main terminal shows, a reported Agent's state glyph
leads the title. The focused title uses the bold focus accent without a
marker; its complete perimeter is emphasized after divider glyphs are painted, including shared
edges, and every title paints after that emphasis. Sidebar navigation suppresses terminal focus cues.
Multiple-Presentation arrows and their count end the leaf's title line in split and maximized views.
A bare pane uses the selector at the end of the top strip. Where a pane's main terminal runs on
another machine than its Tab, its [machine mark](machines.md#machine-marks) follows the title, and
a bare pane's stands at the strip's end, before the selector. The mark only names its machine;
Change machine stays in the pane menu. Selectors on a divider line take pointer precedence over
that divider, and so does the title's text where a drag of it moves the Panel, as
[dragging](#dragging-panels) describes; the other title cells keep the divider's drag
target. A pointer resting on a title's text opens a
[pointer tooltip](../../../docs/tui/overlays-and-status.md#pointer-tooltips) that gives a cut name
in full; its state glyph names nothing.

### Files and pages in Panels

A Panel holds one content, a terminal, a file, a web page, the
[Usage page](native-usage-page.md) or the
[Ports & Processes page](native-ports-and-processes.md), so a Panel draws no tabs of its own:
every file or page is its own Tab in its Area's Tab row, and Panels only split a Tab. A Panel that
shows a file or web page attaches no terminal and shows a card instead. Below a card's lines, one blank
row parts its buttons, which follow in a line, each dropped once the line has no room.

A file's card names the file's path, below its title where that says more than the file's name, as
a change's does, or its title alone where it names no single file, and the file's machine mark
where it differs from its Tab's. While the Client views list another Client holding unsaved changes
to the file, a warning line follows: `Unsaved changes; edit in Desktop`. Its buttons are Open in
Desktop, and Copy path while the file names a path.

A page's card names the page's address without its query and fragment, and its machine mark unless
both the page and its Workspace are this computer, as Desktop's address bar does; then the page's
title, followed by `Profile: <name>` while the page uses a named or Temporary browser profile
instead of the Default one; then `Pages show only in Desktop.` Its buttons are Show in Desktop, and
Copy URL, which copies the whole address, while the page has one.

A card's Desktop button is enabled while the Session serves the Area commands and lists a current
Desktop window, which the [control lane](windows-client-control.md#content-focus) learns; otherwise
the row below the buttons says why it is disabled, except in the moment before the first list
answers. Copy path and Copy URL write through the outer terminal's clipboard on the same effect
queue as a selection copy, under no pane, so they survive a focus or Tab change and report only a
failed or unconfirmed copy. A press anywhere else on the card focuses its Panel, as one on a
terminal does.

The terminal interface runs no page. It opens one only from a clicked web address, through the
[Open Link box](#open-link-box), and never changes a page's browser profile, which Desktop's address
bar and the command line do. Its cards offer no system browser, since a terminal reached over SSH
names no single computer whose browser that would be. Its card says where the page shows, and Show
in Desktop takes the person there.

A Tab that is one page carries the page's title and the page's [machine mark](machines.md#machine-marks),
and its menu, opened on it alone, offers Copy URL in place of Change machine. Closing the page, by
its Tab while this window shows it or by its Panel, sends `content.close` and asks nothing here; a
page that asks before it is left refuses, and the status line says to close it in Desktop, where a
person answers the page. A Tab this window does not show, or a set of Tabs, closes as Tabs do.

### Open Link box

A `Ctrl`+click on a web address that the [link setting](native-mouse-input.md#link-activation) sends
to Orchbee opens the dialog titled `Open Link`. It names the address without its query and fragment
and, unless both the clicked terminal's machine and its Workspace are this computer, that machine's
mark, since the page runs where the terminal does; for an address local to a remote machine,
`The address is on <machine>, so it opens only in Orchbee.` follows. Then
`Pages show only in Desktop.` Its hint row reads
`Esc close │ Enter put beside │ f float │ t new Tab │ b system browser`, the keys that do not fit
the window going from the last.

`Enter` opens the page in the Panel beside the terminal, `f` in the Workspace's floating window,
which every Desktop window shows, and `t` in a new Tab after the terminal's, each through
`content.web.open` with the terminal as its opener and the Default browser profile. The box closes
as the command goes; once the page lands, the window shows its card there unless the person acted
meanwhile, and a refusal is a status notice. While a page from an earlier box is still on its way, a
key that places another says so in the box instead. `b` opens the address in the system browser,
once; the row leaves it out where the window's host opens no system browser, as over SSH, and for an
address local to a remote machine. `Esc`, the frame's close control and a press outside close the
box, since closing it loses nothing, and only a box a frame painted takes its other keys.

### Dragging Panels

While the Session serves the Area commands, a drag of a Panel's title moves the whole Panel: its
text, which takes pointer precedence over the divider beneath, and the cells of its title line
beside its text that no divider takes. Movement of two columns or one row latches the drag. A
release where the drag shows a place moves the Panel there, as [Move to…](native-action-menus.md)
moves a content:

- `Make a floating window` (`放成浮窗`), a box at the layout's top right while the drag runs, floats
  it, unless it is all a floating window holds.
- The Tab row makes it a new Tab at the boundary nearest the pointer, marked as a Tab drag's drop,
  never between pinned Tabs and nowhere beside the Tab it empties, which closes.
- The quarter of another Panel at each edge splits that Panel on that side, where the Panel moves
  beside it.
- The rest of another Panel, its title line included, makes it a new Tab right after the Tab this
  window shows in that Area, as a drop on the middle of a VS Code editor group opens there, past
  the pinned Tabs.

Another Area of the layout takes the Panel the same way: its Tab row, and the Panels of the Tab it
shows. A box over the layout takes the pointer from the Areas beneath it.

What a drop moves shows where it lands and takes the focus, as after Move to…: a Panel moved beside
another or to a new Tab shows there what it showed. While a Panel is maximized, no Panel takes a
drop. A Panel dropped anywhere on itself, its edges and title included, moves nothing. The dragged
title takes a dragged Tab's tint; the place a release takes is outlined in the bold focus color
around what the release does, such as `Move to a new Tab` (`移到新标签页`), with a split's new
divider drawn; and the status line reads `Release: Split Panel right · Esc cancel`
(`松开：向右拆分面板 · Esc 取消`), or
`Can't go between pinned Tabs · Esc cancel` or `Release here to cancel · Esc cancel` where a release
moves nothing. Escape, a modifier, focus loss, an overlay, or a repaint that moves a place cancels
the drag, and its release then does nothing.

### Dragging onto another Workspace

A drag of a Panel's title, or of a Tab or a group's header that may leave its row, also reaches the
sidebar's Workspace rows, as the GUI's does. A rest of 0.6 s on another Workspace's row shows that
Workspace's first Area, and the drag goes on there; a rest on the Workspace this window shows
changes nothing. A release on another Workspace's row moves a Tab to the end of that
Workspace's first Area, the row taking the bold focus color while it would and the status line
reading `Release: Move to this Workspace · Esc cancel` (`松开：移到这个工作区 · Esc 取消`); a
Panel's title lands on no row.

Once a rest has shown another Workspace, what the drag carries lands only in the Workspace shown
last, with its machine and directory unchanged. A Tab lands on the Area this window focuses and on
the other Areas of that Workspace's layout as it lands on another Area, never on the Area it came
from, and makes no new Area or floating window there. A Panel lands on the focused Area's Tab row
and on the Panels of the Tab it shows as it lands on its own Tab's, a lone Panel taking it as a
framed Panel's body does, but floats nowhere. What lands shows where it landed, as after any move.
A rest on the row of the Workspace the drag started in shows again the Area it started in, where the
drag goes on as it began, new Areas and the floating window included, once the switch has settled
and a frame paints that Area as the press found it. Escape, a release where nothing lands, and
whatever else cancels the drag show again the Area it started in.

### Areas side by side

At Full and Compact, the current Workspace's layout splits its [Areas of Tabs](native-context-selection.md#areas-of-tabs)
side by side or one above another by the split ratios the Session holds, with a one-cell line in
`frame-divider` between them, joined where lines meet; the File Bar takes no room, its place going
to its neighbor. Each Area has its own Tab strip on its top row, drawn as the top strip, and its
Panel below. While other Areas stand beside it, the strip of the Area this window focuses names its
current Tab in the focus color; the others draw their strip without `+` and their Panel in the
unfocused frame, live as [floating windows](#floating-windows) describe. A press on one of their
controls acts at once and focuses that Area as well: a Tab shows that Tab there, the `[x]` of the
Tab shown closes that Tab as the strip of the focused Area closes it, a group's header folds or
unfolds the group, and a divider between its Panels drags as the focused Area's does. A drag of a
Tab or a group's header focuses that Area and goes on as a drag on the focused strip does, and the
secondary button on one, or on the strip's blank cells, opens its menu or the Area's there. The focus moves at once while nothing else is under
way, and a press that waits for it only focuses the Area. A press elsewhere on one focuses it. A
folded group stays folded in every Area this window draws.

The Areas always stand side by side there, however many the layout splits, so a drop on an Area's
edge shows what it previewed and a layout looks the same in every window. Each keeps at least 24
columns by 4 rows, and where the window has too few cells for that, the Areas divide them by those
sizes. Mobile and Minimal draw the focused Area alone.

While the Session serves the Area commands, a drag of a line between Areas moves it: the line
where it would stand follows the pointer in the bold focus color, short of where an Area on either
side would fall below those 24 columns or 4 rows, or past a tenth of the split, and the release sends
`area.set-split-ratio` with the split's share before and after, which every window then lays out. Shift, an
overlay, or a repaint without the line cancels the drag; a release where it started changes nothing,
and one the Server refuses leaves the sizes as they were and says `Couldn't resize the Areas.`
(`没能调整区域大小。`).

An Area this window [maximized](native-context-selection.md#areas-of-tabs) takes the whole layout
alone, and the status line names it as context, `Area maximized` (`区域已最大化`),
with `Ctrl+b Z` to restore, before a maximized Panel's own `Maximized`.

### Floating windows

At Full, a [floating Area](native-context-selection.md#floating-areas) shown as a window is a box
over the layout: its Tab strip on the top row and its Panel below in a rounded frame, which is the
frame of a split Panel's own; a bare pane's frame takes the focus color while it holds the keyboard.
A box is half the layout wide and three fifths of it high at its right, one cell from the top, each
later box two cells down and left of the one before, at least 24 by 6 cells, and never on the
layout's last row. The layout and every box draw the Tab they show live, but only the Area the
window focuses takes the keyboard and shows the caret; the others draw their Panel in the unfocused
frame, and their strip's controls act as [Areas side by side](#areas-side-by-side) describe. Their
panes attach as the focused Area's do, up to twelve of them; a further pane, or one whose viewer
failed, shows its terminal as a read-only view reads it, the first four such panes, the front-most
Area's first, cropped as a live pane crops a larger terminal or padded with blank cells, with no
cursor, and any other names what it shows. A pane the Server has no room for, which waits for room
as the [runtime](workbench-client-runtime.md) describes, names what it shows and, below the name
in `text-secondary`, `Not shown live: Orchbee's windows show too many terminals at once. It shows
here again by itself once fewer are shown.` (`未实时显示：Orchbee 各窗口同时显示的终端太多。少显示几个后，它会自动重新显示在这里。`);
a pane of the focused Area waiting so shows the same words in place of its terminal, and so does the
status line. A press on a pane of one focuses that Area and that pane
and raises a box to the top; a press elsewhere on it focuses the Area. A drag of a box's strip cells
that hold no Tab or control moves it, and a drag of its bottom-right corner sizes it, both inside
the layout and off its last row, an outline showing where it lands until the release; this window
keeps the box there until it closes, and the release focuses a box it drew without the focus, as a
click there does. Two clicks on those strip cells expand the box over the layout or, expanded,
return it to its box. An expanded window, and any floating Area this window shows below Full, takes
the layout's place instead and covers the other boxes; its strip leads with `Floating window` (`浮窗`)
in bold `text-secondary` where the strip is 40 cells or wider. A floating Area's strip offers no
`+`; the strip of every box, and of the one this window shows in place of the layout, ends with
`[_]`, which shrinks it to picture-in-picture, `[□]` (`[^]` in ASCII) at Full, which expands the box
over the layout or returns it to its box, and `[x]`, which closes it with all its Tabs. On a box
this window does not focus, `[□]` and `[x]` focus it as well, and `[_]` leaves the focus where it
is. Their tooltips name them, `Expand` (`展开`) and `Restore` (`还原`), and the close with the count of
contents it closes when
there are several. A strip narrower than 16 cells, and the Mobile Tab bar, keep the controls out;
the global menu still reaches them. At Full, each floating Area shrunk to picture-in-picture is a
picture-in-picture box at the layout's bottom right, 32 cells wide, stacked upward above the last
row while the upper half stays clear. Its first row names the content a restore shows, as that
Panel's title does, followed by `· {count} items` (`等 {count} 项`) while it holds several contents;
the name gives way first. A second row follows with the state of the Agent in the Tab a restore
shows, else the path of the file it shows.
While the Tab shows a terminal, a last row in `text-secondary` holds the terminal's bottom-most row
with text, trimmed, in the first four such boxes; it stays blank until the terminal's first frame. A
press restores it; its tooltip says `Restore {name}` (`还原 {name}`). A box takes the pointer input
and hides the caret of the panes beneath it, and while any box covers the Area the window focuses,
panes place no host images, as under an overlay. Below Full, and for picture-in-picture boxes that
do not fit, the status line counts the floating windows it does not show as context, such as
`2 floating windows` (`2 个浮窗`), with `Ctrl+b F` to restore.

The renderer, PTY dimensions, popups and read-only layout queries share
this geometry; maximized hidden leaves retain their canonical unmaximized dimensions.
Inactive terminal content retains normal text contrast; focus is expressed by
pane chrome and the cursor, without applying DIM to another program's content.
The shell paints the terminal canvas first, then persistent chrome backgrounds
for the sidebar and the Tab strip's own surface. Overlays paint their
own complete opaque surface; frames and titles express boundary and focus rather
than supplying the only visible distinction between regions.

The top strip reserves its space for terminal navigation. Copy mode replaces it with
its controls, or overlays the first workbench row when no strip exists. On the three-row
[Mobile Tab bar](#mobile-tab-bar) it covers all three rows and puts its controls on the middle
one.
These controls reserve no additional terminal geometry; painted control cells take pointer
precedence over the content beneath them. Their behavior belongs to the owning action and copy
references.

## Quick creation controls

The top strip reserves three cells for `+` after the last visible Tab,
including an empty canonical Workspace. The current Tab and create control share the strip;
Presentation selectors belong to pane title lines, or to the strip's end for a bare pane. Controls
disappear with the strip below Compact.
The fixed New Workspace row opens the menu of the rows that [start work](native-action-menus.md);
an eligible current-site Project row has a create action beside its row menu whenever the painted
width admits a separate control. Current-site rows belong to the attached Client's Session, which
the Client's own topology identifies even while no Workspace is open, so a Project left empty keeps
its menu and create action and has the row that makes its first Workspace. Disclosure, content, create and menu cells are disjoint. Compact
glyphs are locale-neutral; full action labels and unavailable reasons use
the existing English and Chinese catalogs.

| Entry               | Existing action and authority                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tab-strip `+`       | `DrawnTabCreate` freezes the Session, snapshot revision and context. An unmodified left press arms a local pointer gesture; matching release inside the same still-exposed rectangle asks `WorkbenchClientUi` to revalidate that proof, then hands `ClientAction::CreateTab` to the ordinary dispatcher and membership admission. No effect occurs on press. |
| New Workspace row   | An unmodified left press arms the exact painted action; a matching release inside the still-exposed extent opens the menu of the rows that start work, whose source is the current Workspace. No effect occurs on press.                                                                                                                                     |
| Project-row `+`     | Opens the same menu for the exact painted Project, in which every row of it starts. Existing capability checks remain; no child Workspace is selected implicitly.                                                                                                                                                                                            |
| Empty Project's row | A matching release, or Enter in sidebar navigation, makes the exact Project's first Workspace at once in this computer's home folder, and the keyboard goes to its terminal. The row has no menu, close or reorder of its own, Left goes to the heading, and it is absent while that Workspace is being made and from Search.                                |

Right-clicking the Tab-strip `+` lists the saved launch profiles and the Agents that start in a new
Tab, unless a single profile is all it would hold. The profile menu
retains the same exact `DrawnTabCreate` context proof. See [Tab menus](native-tab-groups.md#pointer-arrangement-and-menu-navigation).

Tab-create gestures cancel on changed identity, geometry, covering capture, released pointer
capture or an outside release. The release packet's remaining bytes, including paste, never
reach a pane even when the proof is refused. Menu entries retain the existing capture and
cancellation lifecycle. The keyboard routes remain: configured New Tab (default `Ctrl+b c`),
Workspace creation (`Ctrl+b a`), quick Workspace (`Ctrl+b Shift+N`) and the global/Project
menus. These controls own no new business state, terminal identity or persistence.

## Sidebar Agent discovery

The unified sidebar joins the existing eligible Agent projection to exact owners.
A Workspace groups its Agent rows by Panel in canonical Tab and Panel order. Each group opens its
main terminal. If that terminal runs no Agent, the terminal mark `>` (`$` in ASCII) and its name
stand for it; a Panel's terminal list marks such a terminal the same way. Sub-Agents
sit one level deeper. The main row's state cell becomes a disclosure on hover or keyboard focus.
A folded main row shows its sub-Agents' glyphs in urgency order. A folded Workspace gives each
main a line, with the sub-Agents after a `│` divider; where no main has sub-Agents, the mains'
glyphs share one line in canonical order instead. Wrapped glyphs align after the divider.
This summary reads the complete physical checkpoint, keeping waiting states visible through
Agent filters. The shown terminal's glyph is underlined when its row is folded away. A glyph opens
nothing of its own: the summary belongs to the row it stands in, a folded main row's to that main
row and a folded Workspace's to the Workspace. Project and Recents headings fold without
summarizing the state of their Workspaces.

A Workspace shows its Agent rows from its first Agent on, and a fold or unfold the person chose
lasts while the Workspace exists, through Agents that come and go. Folded, a Workspace whose one
main row has no sub-Agents names that row on its status line as the row itself does: its state
glyph, its name, the mark its row writes, and what its row shows at its end. Selecting a Workspace, folded or not,
opens the Workspace, never one of its terminals. Loading, unavailable, empty and no-match
placeholders never become sidebar rows.

Agent, Workspace status-line and Tab state glyphs keep completed turns green after focus or reading.
Accepted terminal text, paste, deletion, completion or line-editing
input changes the exact observed completion to a Client-local idle presentation. Focus, hover,
scrolling, cursor movement, copy and rejected input do not. The observation, outcome and notification
inputs remain canonical; a newer state or terminal incarnation cannot inherit the edited version.
A double-click on a Done Agent's sidebar row, two clicks on it within 350 ms, also asks this
computer's Session to acknowledge that exact terminal binding, as the GUI's double-click does; the
row still opens the Agent, and a Session without that capability is left to typed input.
Sidebar, Tab and pane-title state glyphs are hexagons echoing the honeycomb mark: color names the
state and the shape says whether the Agent is at rest, as the GUI's glyph does, wherever the glyph
stands. Idle is the hollow `⬡` (U+2B21) and every other known state the filled `⬢` (U+2B22), in a
[text console](../../../docs/tui/terminal-environment.md#capability-detection) `○` and `●`;
selection rests on the row's fill, the guide and the title. Working breathes from
white to gray over two seconds on the shared 100 ms clock; terminal-native Working uses the host
foreground and adopts the current Tab's paired foreground. Idle is gray; attention, done and
error use the fixed traffic-light `agent-attention`, `agent-done` and `agent-error` roles, one value
per polarity in every theme and host (`#FEBC2E`, `#28C840` and `#FF5F57` on a dark appearance or
an unknown one, `#AD6F00`, `#009100` and `#E1423E` on a light one), which 16-color hosts show as Yellow,
Green and Red; their state words keep the status text roles. Opening, from the moment an Agent process is
seen until its screen is first recognised, draws exactly the Working glyph and breathing; only its
state word, Starting, differs. Unknown uses secondary-gray `•`; the default Workspace identity uses
`•`. Attention alternates full and half
intensity every 500 ms. The Picker owns the phase and only advances while observed Agents need
animation. Rendering stays pure. Without color the shape alone tells states apart: no-color and
Monochrome hosts draw `⬢` Working, `#` attention, `+` done, `x` error, `⬡` idle and `•` unknown,
and keep distinguishable outcomes without color breathing. ASCII uses `-\|/` Working
frames and `#`, `+`, `x`, `o`, `.`. The hexagons are East Asian Neutral, so they measure
one cell even on hosts that widen ambiguous-width text, as circles such as `●` are not. The shared palette is owned by
[`@orchbee/design-tokens`](../../../packages/design-tokens/README.md): Working is neutral, idle
retains its GrokNight color, and the TUI's attention, done and error glyphs, like the Web and
Desktop windows' colors for them, use the fixed values above. Light themes use a dark breathing
hexagon for
contrast, and reduced-color hosts use bright/dim intensity. Truecolor System themes retain smooth
interpolation while their canvas stays host-relative: observed outer-host colors or neutral endpoints
for the theme polarity drive the fade, independently of child-terminal color preferences.

The fixed Search row opens [Search](native-action-menus.md#search) on All over the sidebar, with
its query taking the keys. Closing Search gives the keys back to what had them, while a row it
takes leaves the sidebar first, as a chosen sidebar row does.
Within explicit sidebar keyboard ownership, `Shift+N` invokes the same
New Workspace action and `/` opens the same Search, which gives the keys back to the sidebar
unless it takes a row; the action menu's search lists these bindings as sidebar key rows. The fixed
actions show those local key labels only while that owner is active, and derive them from
`SIDEBAR_BINDINGS` rather than embedded copy. If the complete key label does not fit, it is omitted.
An exclusive input capture may preserve the Picker's remembered row focus for recovery, but it
suppresses the sidebar focus border, row navigation cue and owner-local labels so the capturing
surface remains the only visible keyboard owner.
The existing global `Ctrl+b Shift+N` creation route remains available. Query editing and
cancellation follow the action menu's capture rules, and opening either action consumes the
input packet tail. Search's Agents and Workspaces filters browse the Agents and the Workspaces;
this layout does not assign browse/filter controls to group headings. The fixed bottom Settings entry opens the existing settings editor directly,
matching the GUI sidebar entry. It stays outside the scrolling tree and has no Menu or machine
label. Its complete configured key path appears when it fits, using the binding registry rather
than a hard-coded default. Keyboard users open Settings with the configured action (default `Ctrl+b ,`); `Ctrl+b F2`
renames a Tab. Global actions remain on `Ctrl+b Space`, Search on `Ctrl+b /` and
Settings › Machines on `Ctrl+b Shift+M`. Hidden sidebars publish no sidebar hits. All entry
points retain existing admission and capture ownership.

Rendering consumes trusted picker rows, the shared window, geometry and binding registry. It
performs no observation or backend command.

## Sidebar navigation model

Clicking or pressing Enter on a Workspace activates its exact target directly,
without painting a machine, workspace or Agent picker as a transition. Activation reuses the
current Session and its per-location selection memory. Current Workspace,
Tabs and content follow the installed Session selection. Pending, superseded and
cancelled requests follow [machine navigation](machines.md#cross-machine-workspace-navigation).

The native sidebar renders Workspaces and optional Project groups from the active Client's
canonical snapshot: Projects first, then one Recents heading over the Workspaces outside any
Project. A saved machine runs terminals of this Session, so the sidebar lists no other machine's
Workspaces; releases up to 0.1.0-beta.26 merged in those of each saved machine's own Session. A
Workspace row on another machine than this computer names that machine at the end of its first line
in regular weight, and this computer's Workspaces write no mark; when the line is short, a machine
name over eight cells shortens first, to eight, then the Workspace name down to four cells, then the
machine name down to `@` and four cells, always in its middle so that its last three cells stay, as
in `@buil…t-2`. An Agent row or a main
terminal's row names its machine where it differs from the row above it, as
[machine marks](machines.md#machine-marks) set out. Such a mark only names its machine: a press on
it is a press on its row.
Grouped ordinary and Git-worktree-backed Workspaces share the same level; every Workspace
owns its Agent children. `machine_spaces::Checkpoint` retains Project IDs and labels from
the same fenced Snapshot as Workspaces, including empty Projects with their own menu and
creation controls. The active Client supplies validated topology on each UI tick, plus at most one
admitted move as a reversible display. The independent observer supplies exact-identity metadata
and Git evidence; a newer canonical revision supersedes older local topology. New topology never
waits for a metadata read.

`machine_picker::Picker` owns Project and Recents expansion, independent Agent-list collapse
preferences per Context, keyboard row focus and one shared window. `SidebarTarget::Project`
carries Machine/Session/Project identity; `SidebarTarget::Recents` carries Machine/Session
identity and parents that Session's Workspaces outside any Project; `SidebarTarget::Context` carries Machine
and the full `ClientContextTarget`; `SidebarTarget::Agent` also retains exact
member and physical binding identity. Optional Project membership is Context metadata,
resolved by `Picker::sidebar_parent` from the current projection. Moving a Workspace or
dissolving its Project never changes its terminal identity, Tab or Panel target. Agent
joining never uses labels or row positions. Duplicate names are allowed: equal sibling labels
paint alone, with no ID annotation or extra line, and stay separate rows by identity.
Canonical Project order, Workspace order within each group or root list, and global
eligible Agent order remain intact.

The shared window stores its manually positioned top row by identity and old neighbor order.
Insertion, reorder, disclosure, background source updates and resize retain that row within viewport bounds; removal uses
the next surviving old neighbor, then the previous one, then the empty origin. Queued wheel work
is discarded when its geometry changes. A provisional creation slot participates in measured
geometry without becoming an identity or shifting the saved real-row anchor. Explicit navigation
or foreground creation resumes the smallest required focus reveal. Domain selection never follows
ordinary viewport movement.

Each successful frame builds one immutable `SidebarSource` from those existing identities,
parentage and action eligibility, then shares it across the frame's `DrawnSidebarTarget` and
`DrawnSidebarFixedTarget` values.
Labels, status text, theme, keyboard focus, pointer presentation and scroll position are absent from
that source. Ordinary row and disclosure presses arm an exact source, semantic part, target and
painted window; release rebuilds the live source once and invokes an existing Picker transition only
when they still match. Fixed actions arm that same source plus the action-specific effect scope;
New Workspace and Browse include the current Machine and Context, while Search and Settings require
no selection scope. Their release likewise rebuilds once and requires the exact source and scope.
A stale release is fenced without an effect. Hover and press never change the current Context, row
focus or selection. Menu, Create, right-click and wheel retain their specialized gesture owners.

| State / event                      | Decision and observable result                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial disclosure / Agent arrival | Each Context's Agent list starts expanded from its first Agent on, including newly observed Agents. Multiple lists remain open together. An explicit collapse or expansion persists through filtering, Agent absence and arrival, and Project collapse while the Context still exists.                                                                                |
| Context disclosure release         | A matching release toggles only that exact visible Context without activating a terminal or taking keyboard focus. Other lists retain their state. Preserve a manually scrolled viewport, cancel pending wheel geometry and retire the painted hit map and packet tail.                                                                                               |
| Enter navigation                   | An available Picker enters explicit keyboard ownership, including an empty tree. Retain a valid prior row focus, otherwise reveal the active Context, its visible Project parent or the first row. Entry may precede the first paint.                                                                                                                                 |
| Arrow / Home / End                 | Move and reveal only the stable keyboard focus among visible rows; do not activate a Context or Agent.                                                                                                                                                                                                                                                                |
| Right / Left                       | Right opens a folded Project, Recents or eligible Context; on an expanded row it enters the first child immediately. Left moves from an Agent to its Context, folds an expanded Context before moving to its Project or Recents heading, or folds a group heading. Enter on a Project or Recents toggles it.                                                          |
| Enter on Context / Agent           | Return one identity-checked `Activate(Selection)` for the exact visible target, including an Agent's existing Tab and Panel. The existing owner applies it; the current Agent is a no-op and focus movement never writes `Picker.request`.                                                                                                                            |
| Menu                               | Context and Project rows retain their existing menu intent and admission; Agent rows open their Rename and Close menu; Recents rows invent no menu. F1 does nothing.                                                                                                                                                                                                  |
| Source replacement / collapse      | Prune a disclosure preference only when its target disappears. Group and Context folding preserve the active terminal and hidden disclosure preferences; a folded Context takes its hidden current Agent's fill. Retain exact visible focus; otherwise use the nearest visible ancestor, then the bounded prior position. Removed IDs never redirect to equal labels. |
| Regroup / dissolve                 | Resolve an existing Workspace or Agent's ancestors from current Project metadata. Retain its exact focus when visible; if regrouped under a folded Project or Recents, focus that heading. For a removed identity, recover through its last known surviving ancestors before the prior position.                                                                      |
| Wheel / key reveal                 | Workspace and Agent hits use the same coalesced, viewport-capped wheel window. Keyboard movement resumes focus reveal; wheel movement does not activate a target.                                                                                                                                                                                                     |
| Escape / hidden sidebar            | Leave keyboard ownership and consume its packet tail. Hiding the last observation consumer releases source rows and obsolete disclosure; ordinary terminal input retains its existing owner.                                                                                                                                                                          |

Agent vertical guides occupy a fixed one-cell track under the Workspace name. Configured
continuation rows align with the Workspace name. Secondary rows use metadata text and retain
explicit token overrides. Current Contexts and Agents use the same neutral current surface, including a
current Workspace whose current Agent is visible. The fill alone marks current
identity in the named themes; terminal-native also underlines it, and so does any collapsed palette
or Monochrome that leaves no fill. Agent state and keyboard navigation remain in separate cells.

Project, Recents and Context disclosure glyphs, identity text and row menus have disjoint painted extents.
The primary row target covers every continuation, internal configured leading space and all cells
beneath frontmost disclosure, Create and revealed close targets. External group gaps remain inert. `SIDEBAR_BINDINGS` owns key matching and localized discovery. The
dispatcher owns capture precedence, stale-paint rejection and packet-tail fencing;
the menu owner retains capability checks and execution. Project menus never choose
a child Workspace. Mouse and keyboard disclosure share Picker transitions; navigation
keys apply only during explicit sidebar input ownership. GUI correspondence covers hierarchy and identity semantics,
without claiming pixel or backend equivalence.

## Sidebar width and restoration model

`tui_layout::SidebarWidth` admits 24 through 60 columns, defaulting to 30. This is an
explicit Client-local preference owned by Picker, not a content-driven size or a
persisted setting. A visible sidebar uses `min(preferred, host columns / 2)` columns;
the existing Full and Compact floors ensure that this cap remains above the minimum.
`SidebarSurface` carries the preferred value through the existing single shell
projector, terminal geometry and local pane-layout validation. The status chip floats within the columns to the right of a visible sidebar. Host shrinkage clamps only the effective rectangle, retaining
the preference for later restoration.

| State / event            | Decision and invariant                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full / Compact / Minimal | Keep existing tier and visibility intent rules: Full docks, Compact docks while content keeps 60 columns and otherwise shows an explicitly requested overlay, Minimal hides the sidebar. Width does not automatically open an overlay or change wide-window visibility intent.                                                                                                             |
| Mobile                   | Only an explicit request opens the [list screen](#mobile-sidebar-list). It has no width drag and keeps the retained preference for wider hosts.                                                                                                                                                                                                                                            |
| Pointer press / motion   | A plain left press on the existing one-column right border captures its exact viewport, full preferred surface and effective sidebar rectangle. Absolute displacement produces a reversible live width: rows, border hits and docked terminal geometry move together. Width preference, row focus, expansion and navigation requests remain unchanged while held.                          |
| Matching left release    | Revalidate the painted target and compare the original preferred width with the current preference. Commit the changed candidate once through Picker, retire old hit geometry and run the existing layout boundary. Equal effective rectangles cannot authorize a stale preferred value.                                                                                                   |
| Cancel / stale source    | Escape, Shift, host resize, hidden sidebar, covering capture or loss of the painted target discards the preview. Zero displacement and clamped no-op releases preserve the original preference. The input owner retains release and packet retirement.                                                                                                                                     |
| Width commit             | Clear queued sidebar wheel work and resume height-aware focus reveal. Preserve keyboard ownership, expansion, active Context and request. The accepted preference takes over the already projected width; subsequent frames keep labels, row heights, hits and terminal geometry consistent.                                                                                               |
| Hidden restoration       | When Full or Compact can present the sidebar and no covering capture owns the surface, the Tab strip starts with the [sidebar toggle](#sidebar-toggle-and-help). It invokes the existing `ToggleBusinessSidebar` action at the retained width; its keyboard binding and the Menu remain. Minimal and TooSmall keep their existing reduced hints and refusal behavior until the host grows. |

The border hit uses the sidebar control layer, above only its own surface and below
covering modals. Row, menu and border rectangles are disjoint. A read-only local
`ResizeProjection` supplies the same effective width to paint, hit mapping and
terminal-size observation. The pointer keeps the immutable preferred source and
last successful draft-frame proof separately; its own layout changes preserve the
drag, while external owner/viewport/source changes cancel it. Compact overlay width
changes leave the underlying terminal geometry unchanged. Graphics use the existing
cover and rejected-draft repaint lifecycle. Only the actual one-column border uses
the focus accent foreground; neighboring cells render normally at their new geometry. Press, motion, release and
cancellation never add width values or drag instructions to the status area or an overlay.

## Sidebar toggle and Help

Two three-cell [icon actions](../../../docs/tui/components.md#action-controls) give pointer users
the sidebar's visibility and the action menu without knowing the prefix. Both invoke existing Client
actions through global chrome, so no binding, action identity or surface is new:

- The hide toggle `[«]` ends the visible sidebar's first fixed-action row, after
  `[ New Workspace ]`, at the list's last column before the right padding cell, or the
  [Session switcher control](#session-switcher-control)'s row before it where the TUI offers one.
  It invokes `ToggleBusinessSidebar` (`Ctrl+b b`), which closes a docked sidebar or an overlay
  alike.
- While an available sidebar is hidden at Full or Compact, the show toggle `[»]` leads the Tab
  strip, one strip cell before the Tabs or the switcher control, and invokes the same action. The
  toggle therefore stays on the first row in both states.
- Help `[?]` ends the Settings row in the hide toggle's columns and invokes `OpenActionMenu`, the
  same action menu as `Ctrl+b ?`, where every key can be searched.

`«` and `»` mean only this toggle. Their simplified-glyph fallbacks `[<]` and `[>]` share the
Previous and Next characters because their tracks never coincide: the toggle holds the sidebar's
top corner and the strip's leading edge, while Previous and Next flank a page or count. Both
controls rest, hover and press as icon actions and sit on the sidebar's own hit layer, or the
foreground on the strip. Their pointer tooltips name Hide sidebar, Show sidebar or Shortcuts with
the key from the effective binding table. Release revalidates the painted state: hide needs an
available visible sidebar, show an available hidden one, and Help a closed action menu.

Visibility is session state, like the width preference: hiding keeps the preferred width for the
next show, and neither persists across Client restarts. An admitted sidebar is at least 24
columns, so both controls fit beside their actions at every presentable width in both locales; at
the default 30 columns the first row's English shortcut hint gives way to the toggle. Each control
keeps two blank cells after the action it follows: in a narrower painted region, the toggle drops
once the first row cannot keep them after New Workspace, and Help once the Settings row cannot
keep them after Settings. Neither overlaps New Workspace, Search, Settings or row text. Minimal and TooSmall paint neither toggle; the keyboard toggle remains. A touch-spaced
[list screen](#mobile-sidebar-list) paints both at touch size. The GUI does not present these
controls yet.

### Update control

While Update is offered, for a version staged ready that is newer than the store's active version
and this Client, the active version the TUI switches to, or the move of an older Session onto this
Client's version while it waits, `[ Update ]` (`[ 更新 ]`) ends the Settings row two blank cells before Help, as an ordinary standing-chrome button: its label
in `text-primary` on the ordinary fill, or `[ Update ]` brackets in monochrome and NO_COLOR. It
invokes the Update Client Action through global chrome, as the action menu's Update row does. Its
pointer tooltip is the effect line "Update to Orchbee {version}. Terminals keep running."
(`更新到 Orchbee {version}，终端继续运行。`), or for the move "Update the Session to Orchbee
{version}. Terminals keep running." (`将会话更新到 Orchbee {version}，终端继续运行。`). A development build never shows it. Each claim on the
row takes only what the claims before it leave, in the order Settings, Update, Help, then the
[marker](#environment-marker), which sits between Settings and Update: as the row narrows Help
gives way first and Update takes the row's end, then Update gives way once it cannot keep one
blank cell after Settings, and stays reachable in the action menu. Help returns in the cells
Update gave up when they hold it. Settings' [About Updates row](native-settings.md#about) offers
the same Update, beside Check for updates.

```text
[ Settings ]  Test  [ Update ]  [?]   room for all four
[ 设置 ]       [ 更新 ]  [?]          zh-CN at the default 30 columns
[ Settings ] [ Update ]  [?]          en-US at the default 30 columns: the row is full
[ Settings ] [ Update ]               Help gives way first; Update takes the row's end
[ Settings ]  [?]                     no room for Update
```

The touch Settings row places it the same way at Help's touch size: Settings' target ends a blank
cell before Update's brackets, or before the marker, and that cell belongs to neither; Update's
target runs from its brackets over both touch lines to Help's, or to the row's edge once Help
gives way.

### Environment marker

A development or test build names its environment on the Settings row with two blank cells after
Settings, right-aligned two cells before Update while it shows, otherwise before Help: `Dev` or `Test` (`开发版` or `测试版`) in secondary
text, then, for a build from a checkout, a middle dot and the checkout directory's name in muted
text. Release paints nothing there.

```text
[ Settings ]   Dev · orchbee  [?]     room for the name
[ Settings ]       Dev  [?]           default 30 columns: the name dropped
[ Settings ]  [?]                     no room for the word
```

The marker is the row's last claim: the checkout name drops whole first, then the word, before
Settings, Update or Help gives up a cell, and neither is cut with an ellipsis. It is no target. With a
checkout name, hovering it shows the tooltip "Development build from the orchbee checkout" from
the sidebar surface; without one it offers none. The checkout name is compiled in only when the
build's stem carries the digest of the checkout that built it, so a staged cohort from another
checkout never names this one. The marker hides with the sidebar, and the touch Settings row
places it the same way, ending Settings' target, which otherwise reaches R-7, one cell before it. The GUI sidebar footer shows
the same marker.

## Session switcher control

Where the TUI offers the [Session switcher](session-switcher.md#in-the-tui), its control names the
Session this TUI shows, by its display name, `Default` (`默认`) for an unnamed `default`, or its
name, followed by `▾`. It is an ordinary standing-chrome button whose name truncates with an
ellipsis; a press opens the switcher as `Ctrl+b s` does, and it shows pressed while the menu is
open.

- The visible sidebar's first row holds the control, keeping two blank cells before the hide
  toggle at the row's end; New Workspace and Search start on the row after.
- With the sidebar hidden at Full or Compact, the control follows the show toggle on the Tab strip,
  at most 24 cells wide, and a blank cell, a rule and a blank cell set it off from the Tabs. It
  gives way once fewer than 16 cells would remain for the Tabs.
- The touch-spaced [list screen](#mobile-sidebar-list) gives the control and the toggle its first
  touch row. The Mobile Tab bar has none.
- Minimal and TooSmall paint none; `Ctrl+b s` remains.

While a Session's [stopped page](session-switcher.md#in-the-tui) shows, the sidebar keeps only the
control, the toggle and the Settings row, and the Tab strip and the Mobile Tab bar show no Tabs.
The page takes the terminal area beside any covering sidebar: the title in bold, the sentence in
secondary text, a blank line and Start, the one primary button, with `Enter`, centered together
with two blank cells kept on each side. Where rows run short the blank line gives way first, then
the sentence, then the title. While Start runs the page shows only "Starting “name”…"
(`正在启动「name」…`) in secondary text.

```text
                 This Session is stopped
Start it to open its Workspaces and terminals as they were.

                     [ Start  Enter ]
```

## Mobile sidebar list

Below 60 columns the sidebar is a list screen that covers the whole window, top strip and terminal
included. It is hidden by default, so a Client opens on the current terminal. `Ctrl+b b`
(`ToggleBusinessSidebar`) or the strip's show toggle opens it, and the list takes the keyboard as
sidebar focus does; a key or paste that reaches the open list while its navigation is idle, after a
pointer press or a closed dialog, returns to that navigation instead of reaching the covered
terminal. The `Ctrl+b` prefix and its binding never reach the terminal, so they decide from that
idle state: `Ctrl+b Shift+B` focuses the navigation rather than leaving it. The hide toggle, Esc or
choosing a row closes it; a chosen row opens its terminal even
when it is already current. Crossing 60 columns keeps an open list open as the narrow overlay, and an
open overlay open as the list; crossing 90 columns closes either, so wide hosts return to their
docked visibility and narrower hosts start hidden. The list draws no divider and keeps the right padding cell. Row density follows the
width the list would have with a divider, the window width plus one.

The status shows no sidebar-navigation chip on the list screen, whose hide toggle and Help stay
painted. Other notices float at the end of the row above Settings and never cover Settings or Help.
Below 24 rows the list keeps the ordinary sidebar composition at full width: three-cell `[«]` and
`[?]`, one line per entry and the overflow scrollbar.

At 24 rows or more the list is spaced for touch. Column R is the window's last, the right padding
cell, and line B the window's last:

| Lines    | Content                                                                                                             | Pointer target                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 0–2      | Line 1: `[ New Workspace ]`, its shortcut hint ending two cells before `[ « ]` at R-5..R-1                          | New Workspace from the left edge to R-7; toggle R-6..R                            |
| 3–4      | Line 3: `[ Search ]`, its shortcut hint ending at R-1                                                               | both lines, left edge to R                                                        |
| 5        | blank                                                                                                               | none                                                                              |
| 6 to B-3 | the list; each entry is its text and one touch line below it                                                        | the entry's own columns over its text and touch line                              |
| B-2, B-1 | Line B-2: `[ Settings ]`, any [Update](#update-control) and [marker](#environment-marker), then `[ ? ]` at R-5..R-1 | Settings from the left edge to R-7, or to its brackets before Update; Help R-6..R |

Where the TUI offers the [Session switcher](#session-switcher-control), its control and `[ « ]`
take line 1 as New Workspace would, and New Workspace, Search and the list each start two lines
lower. A group after the first keeps one inert blank line before it, and touch spacing replaces the
configured item gaps. On overflow the scrollbar runs down column R beside lines 6 to B-3. Hover
and press fill a fixed
action's part of its content line, hint included; hovering `[ « ]` or `[ ? ]` only brightens its
glyph, and pressing fills all seven target cells. Row, selection and current fills cover the
entry's text line. Under a named color theme with a concrete fill, `▀` and `▄` half blocks carry
the fill onto the blank lines above and below, never over text; terminal-native, monochrome and
ASCII glyphs draw none. A press on a touch line counts for the entry or action above it.

The Tab list replaces the list screen when it opens, and the list screen replaces the Tab list:
the two never show together.

## Mobile Tab bar

Below 60 columns the top strip shows only the current Tab. From 24 rows the bar takes three rows,
its content row in the middle and a touch line above and below it; from 12 rows it is one row;
under 12 rows there is no bar. Under a named color theme, the track and current or interaction
fills extend half a cell onto each touch line, giving the whole bar the same two-cell visual
height. At 60 columns and wider the strip is unchanged.

- `[ » ]` leads the content row while the sidebar can open, as the
  [show toggle](#sidebar-toggle-and-help), and opens the [list screen](#mobile-sidebar-list).
- `[ Tabs 8 ]` (`[ 标签页 8 ]`) ends it, the count in the secondary text color, and opens the
  [Tab list](#tab-list). When keeping the word would leave the centered current Tab fewer than 8
  name cells, the button shows only the count, `[ 8 ]`.
- The current Tab, with its state glyph, is centered on the whole bar in the bold
  current fill. Its fill keeps at least 3 blank cells from each button; the wider button constrains
  both sides of the title so truncation preserves the whole-bar center. A name that does not fit
  ends in `…` and shows in full in the pointer tooltip. While a new Workspace replaces the content,
  the bar shows its pending Tab and a count of 1.
- The secondary button anywhere on the bar but `[ » ]` opens the current Tab's menu, as on a Tab of
  the strip.

On the three-row bar each button's target spans one cell beyond its brackets and all three rows;
the space between the two targets opens the Tab list too. Pressing that space fills it; hovering
the Tabs button fills it, and the count-only button brightens as an icon action. On the one-row bar
both buttons drop the blank cell inside each bracket (`[»]`, `[Tabs 8]`) and sit at the bar's
edges. Without a native Workbench Client the row keeps the ordinary strip. The
multiple-Presentation selector is not on the bar.

## Tab list

The Tab list is the Mobile tier's Tab strip turned vertical. It covers the whole window like the
[list screen](#mobile-sidebar-list), with the same touch rows, spacing, fills and half-block halos,
and draws every row from the strip's own tokens in the strip's order. Every row keeps the strip's
targets and actions, so no Tab action, menu or persisted record is new.

At 24 rows or more, with column R the window's last and line B its last:

| Lines    | Content                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------- |
| 0–2      | Line 1: `[ New Tab ]` (`[ 新建标签页 ]`) and `[ « ]` at R-5..R-1, targets as on the list screen |
| 4        | the current Workspace's name                                                                    |
| 6 to B-1 | one row per Tab or group header: its text line and one touch line below it, scrolling           |
| B        | the status chip                                                                                 |

- Pinned Tabs come first; the strip's rule falls on the touch line above the first unpinned row.
- A Tab Group's header row is filled with its color across the row, with its name, bold, at
  column 1 and `▾` or `▸` in the current Tab's close-glyph column. Its member Tabs are indented by
  two cells beside a bar `│` of its color at column 1 that runs from the first member's line through
  the last's, touch lines included. A collapsed group's row carries its hidden members' state glyph
  after the name, as its strip header does, and takes the current fill while it hides the
  current Tab, which then shows no row and no `[ x ]`, as on the strip.
- Row content follows the strip token: state glyph, then name cut with `…`. The current
  Tab's row has the current fill across the width and ends with `[ x ]` at R-5..R-1, a seven-cell
  target that requests its close as the strip's close button does.
- Hover and press fill a row's text line; a selected row keeps the selection fill.

Below 24 rows the list closes up: `[ New Tab ]` and `[«]` on line 0, the Workspace's name on line
1, rows from line 3 at one line each, the rule on a line of its own and the current row's close
`[x]`. The last line stays free of row text in both forms.

Choosing a Tab row selects that Tab and closes the list; choosing a group header collapses or
expands the group and keeps the list open. `[ « ]`, Esc and `[ New Tab ]` close it; it also closes
when the window reaches 60 columns, and it opens only in the Mobile tier. The secondary button on a
row opens the Tab menu (rename, pin, group, close) beside it, as on the strip; a Tab's
[machine mark](machines.md#machine-marks) is part of its row. Dragging a row
reorders through the strip's drag with the same rules: into and out of groups, never across the
pinned rule. The drop shows as a line between rows, indented when the drop joins a group. The wheel
scrolls three rows a notch.

While open, the list owns the keyboard as the list screen does, with the sidebar bindings: Up and
Down, Home and End move a focus that shows the selection fill; Enter chooses the focused row, or
the current Tab's before any move; Right and Left expand and collapse a focused header, and Left on
a member moves to its header; F2 opens the focused row's Tab menu; Ctrl+Up and Ctrl+Down move the
focused Tab; Shift+N creates a Tab. Paste is dropped, and the prefix still opens the shell's
binding layer. No key opens the list; the bar's targets do.

## Status line

The status reserves no row. At every presentable tier the workbench, `ShellAreas.panel` and all
terminal, pane, scrollbar and read-only layout projections reach the host's last row.
`ShellAreas.status` names that row to the right of a visible sidebar, and `status_chip_area` insets
it by one cell on each side. The status paints after every overlay as an end-aligned chip within that
area and records only its painted cells as an occluding `HitLayer::Status` surface. Panes return
their cursor instead of placing it, and the shell places it after the status, so a chip hides only a
cursor it covers. The rest of the row stays terminal content. Opening, changing and closing the chip
never resize a PTY, and closing repaints the covered cells. At TooSmall the whole last row carries
the exit hint.

Nothing floats at rest but a usage limit and a one-time hint
([notices](../../../docs/tui/overlays-and-status.md#notices)). Prefix hints appear only after the
effective prefix is pressed and leave when the prefix ends. The chip otherwise appears for other
input modes, sidebar navigation, meaningful notices, connection or recovery,
released pointer capture and persistent states. Directory missing, Disconnected and Terminal
exited show one or two words with their severity marker, followed by the fixing binding when it
fits, such as `Ctrl+b c` to create a Tab for an ended terminal, or the Actions menu for an ended
child terminal, which starts another child terminal or closes that one alone. Every retired connection is
Disconnected, including one whose last operation has an unknown outcome; the pane keeps that full
fact. An exit that does not fit in two words uses the localized compact exit copy; the full exit
result remains with `Locale::native_status` and the pane title. A transient notice leads the exact primary fact and carries no hints; a persistent
state yields to it. Ready and maximized context is available with prefix hints; ordinary controlling status
is omitted, while read-only input remains explicit.
A split Tab that shows only its focused Panel without being maximized, because Minimal and Mobile
draw no Panel chrome or because a split cannot keep its minimum pane size, names that Panel's
position among the Tab's Panels as context, such as `Panel 1/2` (`面板 1/2`), followed by the
effective focus binding toward a neighbor (`switch`, `切换`). It leaves when the split
is drawn again; maximization keeps its own context instead.
Segments follow `docs/tui/overlays-and-status.md`. Prefix hints start with cancel and
`Tab` sidebar; trailing hints drop as whole records. The prefix badge shortens its cancellation hint
to `Esc`, then to the badge alone. Sidebar navigation keeps Back; its Row menu hint yields
first, then Open. One owner paints the status cells per frame: recovery, copy mode,
menus and Settings replace the ordinary chip instead of stacking a second one, and copy mode keeps
its full status row while open.
Runtime producers provide localized facts without embedded shortcut text. The footer appends
an ordered set of complete `KeyHint` controls from the enabled effective dispatcher bindings
or the active local input owner's canonical bindings, using the resolved theme's glyph policy.
It does not rewrite embedded defaults or substitute fallback chords; a hint that does not fit
is omitted as a whole. A recoverable Close status publishes its draw receipt only after the
entire primary fact has been painted.
At TooSmall, a captured independent popup offers only localized resize recovery. Its program
input semantics remain unchanged, but the suspended surface consumes Esc, prefix, paste and
pointer input without forwarding them. Once a usable surface returns, input resumes for the
same popup program and identity.
Covered cells do not forward pointer input or attest unobscured terminal graphics.
The status text area is reported only when completely drawn, preserving the recovery
confirmation gate. The sidebar's Settings action remains outside this rectangle.

## Content area and overlays

An unconnected workbench paints its localized connection guidance and header in the area still
visible beside an overlay sidebar. This authored guidance uses a separate paint rectangle;
canonical shell areas and terminal geometry remain unchanged. While an overlay sidebar is shown,
the panes beneath it are covered: their cursor, graphics and attention cues stay hidden. Typed
input would otherwise reach a Panel whose cursor is hidden, so the narrow overlay takes the keyboard
as the [mobile list](#mobile-sidebar-list) does: opening it with `Ctrl+b b` or the show toggle
focuses its navigation, and a key or paste that reaches it while its navigation is idle returns to
that navigation instead of reaching the covered Panel. Esc closes it as the hide toggle and
`Ctrl+b b` do, and the keyboard returns to the Panel it covered, whose focus the sidebar never
changed. Choosing a row with Enter also closes it.

The [Workbench navigator](native-context-selection.md#capturing-navigator)
uses the existing centered surface with two labeled columns and a window around local focus.
The active marker continues to identify the selected terminal; the selection background shows
the row Enter will open. Complete visible rows publish exact proofs with the successful frame.
Esc/Enter instructions precede optional toggle and movement details; source cases cover both
locales, configured prefix labels, long scrolled columns, 120x41, 120x40 and 80x24. At less than
40x7 inner cells it refuses presentation and releases capture through the fresh-frame fence.
The navigator suppresses pane cursor/focus emphasis. Prefix input also hides the terminal cursor.

Dialogs, reference surfaces (the navigator and Application Settings) and
anchored context menus use the full host viewport, including the sidebar, top strip and last row in
their reference; the status chip paints above them. Sidebar visibility and width never shift these
surfaces, and their placement leaves terminal geometry unchanged. The navigator places
through `tui_layout::place_overlay(area, preferred_width, preferred_height) ->
Option<Rect>`, which resolves to `min(preferred, area - 4)` by `min(preferred, area - 2)`, centered
with the extra cell rounding toward the top-left, and returns `None` when the resolved inner area
would be below 4x3.

A refused overlay is not drawn; the caller reports through the status line instead. Because the
status chip is drawn after every overlay and modal, and hit testing follows the same order, the
never-covered invariant holds even while older surface renderers still compute their own geometry.

## Split panes

`divide_panes(area, orientation)` returns `PaneDivision { first, divider, second }` where `divider`
is exactly one shared cell column or row between the children, or `None` when either child would be
smaller than the documented 4x3 minimum. The old 50/50 intent is preserved: the divider cell is
taken out of the second child's share, so `first` keeps the width a 50% split used to give it.

A leaf draws no edge borders: edges on the region boundary are served by the region frame and edges
facing a divider are served by the divider cell. Each leaf titles itself on the frame or divider
line above its rectangle; the active leaf's title carries focus emphasis while the pane owns input,
and the whole leaf receives the terminal cells. An inactive leaf paints a localized empty state naming the retained terminal
and the focus binding — it never paints fabricated live content. Divider cells are collected during
the walk and drawn once with junction glyphs (`├ ┤ ┬ ┴ ┼`) resolved from neighboring divider cells.

Under a Client-local maximized state (`Ctrl+b z`; the session contract lives in `workbench-client-runtime.md`),
the drawn set narrows to the focused leaf: it renders across the whole content area and records
the only pane hit region, while undrawn leaves still report their canonical leaf rectangles so
their viewers stay alive. The focused leaf reports the whole content area to the wire so its
terminal converges to the maximized size; divider cells are not drawn while maximized. This split
between the drawn/hit set and the observed set is the only maximization geometry effect — the canonical
projection itself is unchanged.

Capturing surfaces replace the pane's focus emphasis with the unfocused frame and secondary title
styles. Reference overlays preserve pane focus and use an unfocused frame. Sidebar section headings
use primary bold text rather than focus color.
The Machine picker and Worktree draft also suppress pane focus and
the terminal cursor while they own input.
The Session status colors only its glyph; its text uses the primary text role.
Ready uses the existing success role, while other phases retain their warning
role. Live and retained terminal cells share the theme-default color projection:
default-marked foreground and background follow the theme, and explicit program
colors remain unchanged.

## Child terminal drawer

While a Panel shows one of its child terminals, the child takes a drawer over the main terminal
instead of the whole pane, as in the desktop window's
[Panel workspace](../../web/docs/workbench.md#panel-workspace), and the main terminal keeps its size
beneath it. The drawer's frame starts three rows below the pane's top and runs to the pane's bottom,
open there; a blank column on each side keeps its sides off the pane's own boundary, and its corners
are the theme's. The child terminal and its history scrollbar take the cells inside the frame, which
set the child's PTY size, and a child created while the main terminal shows starts at that size.
The main terminal's rows give way, down to none, before the child would keep fewer than five rows;
a pane under six columns or two rows has no drawer, and the child then takes the whole pane. The
read-only layout query still reports the pane.

The frame's top edge names the child after one rule cell, as a leaf title names its Panel: its
Agent's state glyph, then its name by the desktop window's rule (its custom label, the title its
program set, then the program it launched; only a child with none of these shows `Terminal N`, its
place among the Panel's children from 1, and a creation label names no terminal), its report's
tokens, and its [machine mark](machines.md#machine-marks) where it runs on another machine than its
main terminal; once the child has ended, how it ended. A pointer resting on a cut name opens the
same tooltip as on a leaf title. The edge ends in `[x]`, whose tooltip says Collapse: it
shows the main terminal and gives it the keyboard, leaving the child running, as a press on the
main terminal's rows or a blank column does, and as choosing the shown child in the list of child
terminals that the selector's count opens does. While no member choice can start, as during a
switch, `[x]` is unavailable and those presses do nothing.

A drag on the rest of the top edge moves the drawer up or down while `[x]` is available, and while
the focused Panel shows a child terminal the [keyboard resize](native-keyboard-resize.md) Up and
Down keys (`Ctrl+b Alt+Up` and `Ctrl+b Alt+Down` by default) move it one step of five percent of
the pane's height, a row at least, also with one Panel or a maximized one; Left and Right still move
a divider, and at its limit the edge stays. A moved top edge leaves the main terminal a row wherever
the child keeps its five. Once a drag is released or a key moves it, every drawer starts at that
share of its pane's height until the TUI exits; until the release the drag moves only its own
drawer, and Escape or Shift cancels it.

The drawer differs from the desktop window's only where a terminal host, or the TUI's own visual
rules, do not allow the same:

| Difference                                            | Constraint                                                                                                                   | What the TUI does instead                                                                                                                                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The main terminal's rows above the drawer are still   | A pane attaches one terminal at a time, so the main terminal detaches while a child shows                                    | They show the main terminal as this Client last drew it, its own background replaced by `surface-inactive` and colors its program chose kept, and it is live again once the drawer collapses |
| The main terminal's rows above the drawer do not fade | A TUI layer never dims the content around it ([overlays](../../../docs/tui/overlays-and-status.md#frame-chrome))             | The drawer's frame sets it apart from them                                                                                                                                                   |
| Opening a child may show its connecting state         | The same single attachment: no child stays attached while the drawer is collapsed                                            | A child this Client last drew at the drawer's size shows that picture at once, as a member switch does; another shows its connecting state until its first frame                             |
| The drawer does not slide                             | A cell grid has no motion                                                                                                    | It appears and goes at once, as the desktop window's does where reduced motion is asked for                                                                                                  |
| Where drawers start is not kept after the TUI exits   | The TUI keeps such layout choices for its own run only, as it does the [sidebar width](#sidebar-width-and-restoration-model) | Each run's drawers start three rows below the pane's top until a person moves one                                                                                                            |
| The top corners are the theme's                       | One corner style applies to every frame ([visual foundations](../../../docs/tui/visual-foundations.md#frames-and-borders))   | A theme with rounded corners rounds them; the frame stays open at the bottom                                                                                                                 |

## Degradation order

Per `docs/tui/layout.md`: drop optional context text, shorten hint labels, drop hint labels while
keeping the mode indicator, undock the side panel, hide the side panel, truncate labels. The tier
table above binds those steps to concrete rows and columns so no surface skips a step.

## Resize

Every frame recomputes the projection from the live host rectangle. A resize to a degenerate
terminal area still yields a nonzero inner projection while the host is at least 4 columns by 3
rows, so the session loop survives small geometry and the too-small screen remains exitable;
keeping the last valid geometry below that floor is the environment slice's concern.

## Correctness evidence

Whole-screen review follows `docs/tui/verification.md`: the current Workspace remains marked
independently of keyboard focus, ordinary sidebars expose only Settings and Help at the bottom,
complete lists show no scrollbar, a single pane fills its panel, and split/maximized views share
their frame and border titles. Review the default theme together with both named RGB themes, empty
and populated sidebars, navigation, hidden sidebar and split/maximized.

The package-private [completed-frame observer](../tests/support/tui_observer.rs) is shared by the
Linux PTY process tests and the [portable observer test family](../tests/tui_observer.rs). Run
`cargo test -p orchbee --test integration --locked tui_observer::` when changing its frame grammar.
This completed-frame claim is limited to healthy renderer output in the controlled Linux fixtures:
terminal restoration can emit the same synchronized-update end, so the observer does not establish
output-failure atomicity or restoration success. Keep the observer and both consumers aligned with
the owning renderers; portable predicate tests do not establish Linux PTY execution or physical
terminal appearance.

## Tab metadata annotations

Pinned Tabs use the localized `Pinned` / `固定` annotation in the navigator; the compact
strip separates them from other Tabs with one vertical rule. It paints each group header as a solid
chip of its color with a disclosure cell and no member count; expanded members keep their ordinary
Tab tokens on a band of the group's color, and a collapsed header identifies an active member. The navigator keeps every canonical
Tab available with its group annotation. Text passes the existing sanitizer and cell-width budget;
painted widths define the exact Tab/group pointer regions. Display annotations never become raw
names or automatic ordinals. The [Tab group contract](native-tab-groups.md) owns disclosure,
configuration and cross-host capability coverage.

Pending and canonical Workspace rows reserve the same nonempty configured token rows, including empty metadata tracks. Late Git information fills those tracks without moving neighboring entries. The heading spacer depends only on available height, never metadata readiness. Style rules may hide text without removing its row.

## Sidebar symbol discovery

A pointer resting on the sidebar opens a [pointer tooltip](../../../docs/tui/overlays-and-status.md#pointer-tooltips) only where a name is cut or a control is a glyph alone, and an Agent row opens its [card](../../../docs/tui/overlays-and-status.md#an-agents-card) from any of its cells. A line that cuts its Workspace name, its main terminal's name or its group heading gives that name in full from its own cells. Text that fits offers nothing. No glyph names its state, and neither a Workspace's location line, a machine mark, a disclosure nor a folded Workspace's status line offers a tooltip. A Workspace's `[x]` names Close Workspace…; only the current Workspace's adds the key that closes it, from the binding table. Group headings and other rows offer only a cut name. Branch text appears as observed, even when it equals the Workspace name or repeats another Workspace's branch for the same folder. Stale observations remain visible.
