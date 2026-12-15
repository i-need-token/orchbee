# Areas, Contents and the Built-in Browser

| Field             | Value                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status            | Accepted by the product owner on 2026-12-13; the owner chose the [slice](#slices) order on 2026-12-14. Rows below restate the owner's decisions; details that follow from today's product, VS Code (tabs, groups, drag and drop, menus), Arc (the link preview) and Warp (terminal links) are the implementers' to settle. Nothing here is implemented until its slice lands                                                          |
| Owner             | Maintainers of `apps/orchbee-server` and `crates/workbench-protocol` for the model and its commands; of `apps/web`, `apps/desktop` and `packages/tab-strip` for the GUI; of `crates/tui` and `apps/orchbee` for the TUI and the CLI; `@orchbee/i18n` maintainers for copy                                                                                                                                                             |
| Current authority | The [Workbench contract](../../schemas/workbench/README.md), the [Workbench authority](../../apps/orchbee-server/docs/workbench-authority.md), the [checkpoint](../../apps/orchbee-server/docs/workbench-checkpoint.md), the [Workbench](../../apps/web/docs/workbench.md), the [File Bar](../../apps/web/docs/file-bar.md), the [TUI layout](../../apps/orchbee/docs/tui-shell-layout.md) and the [glossary](../../docs/GLOSSARY.md) |
| Exit condition    | Delete this proposal once its three slices ship and their rules live in those owners                                                                                                                                                                                                                                                                                                                                                  |

## Outcomes

- A Workspace splits into Areas, and each Area stacks a row of Tabs; a Tab splits into Panels, and
  each Panel stacks contents: terminals, files and web pages. The File Bar is an Area too. One
  Area beside the File Bar is today's screen.
- An Area sits in the layout, floats as a floating window, or shrinks to picture-in-picture.
  Contents, Tabs and Areas move by drag, menu and keyboard; whatever is dragged is the level that
  moves.
- Web pages run inside Desktop, on the machine of the terminal that opened them, so `localhost`
  in a remote terminal's link opens that machine's server. The TUI shows a page as a card.
- Agents read the layout people see, place pages beside their terminal, operate them through
  `orchbee browser` commands, and move or close single contents.
- Which contents exist and where they sit is shared by every Client; how a window arranges them on
  its screen stays with that window, which folds the Areas it has no room for.

## Model

```text
Session
└ Workspace
  └ layout: Areas split freely, some floating
    ├ Area of Tabs
    │ └ Tab (grouped, pinned)
    │   └ Panels split freely
    │     └ Panel
    │       └ contents: a terminal with its child terminals, a file, a web page
    └ File Bar (an Area): Explorer, Search, Source Control
```

- The same structure applies twice: a Workspace splits into Areas that stack Tabs, and a Tab
  splits into Panels that stack contents. VS Code has only the first level.
- Outside the layout: the Sidebar, which chooses the Workspace a window shows; the preview, a
  per-window layer; and the window itself.
- New concepts extend one of three ways, named when added: a level above (two Workspaces side by
  side in one window), a peer kind (an Agent list Area, a File Bar view, an Agent conversation or
  plugin page as content), or a level below (developer tools under a page, as child terminals sit
  under a terminal).
- The internal Terminal Context is today's only Area; it becomes the Area, and a Workspace may have
  several. Tab Groups and pinned Tabs stay inside one Area.

### Invariants

1. Everything has one parent and is in one place at a time. A move changes the parent; nothing is
   copied or mirrored.
2. A move never interrupts a content: a terminal keeps its process, child terminals and drawer; a
   page keeps its document, form input and scroll position; a file keeps its unsaved edits.
3. Every content has its own machine, and a move never changes it. A new terminal or blank page
   takes its Tab's machine, else its Workspace's; Panels and Areas record none.
4. No container exists without content. A Panel whose last content leaves closes, and so does a Tab
   whose last Panel leaves, and an Area whose last Tab leaves, floating or not. The last Area of
   Tabs in the layout stays when empty and never floats. The File Bar always has its three views.
   A Workspace with a floating window is not empty: moving its last Panel to another Workspace no
   longer deletes it.

### Contents

| Kind     | Holds                                                                    | Identity                     |
| -------- | ------------------------------------------------------------------------ | ---------------------------- |
| Terminal | A main terminal with its ordered child terminals; Agent state            | Its main terminal's identity |
| File     | A path on a machine, previewed or edited; whether it has unsaved changes | Its own content identity     |
| Web page | URL, title, profile, machine and where it was opened from                | Its own content identity     |

- Child terminals keep today's rules: they belong to their main terminal, switch through the bottom
  bar and drawer, and never leave it.
- One file on one machine is open once per Workspace; opening it again from the File Bar, Search,
  a terminal link or a floating window shows the open one. The same path on two machines is two
  files.
- One window edits an unsaved file at a time; the others show it read-only, marked as edited in
  another window, until it is saved or given up. Where a file sits is shared; which window edits it
  is not, so moving it in Desktop keeps Desktop the editor.

## Shared and per-window state

Shared by every Client and readable by Agents: the layout (Areas, splits and ratios, which float,
where the File Bar is), each Area's Tabs, order and groups, each Tab's Panel splits and ratios,
each Panel's contents and order, and each content's machine, URL, title and profile.

Each window keeps: the Workspace it shows, the Tab each Area shows, the focused Area and Panel,
maximization (a Panel over its Area, an Area over the layout), the content each Panel shows,
each floating window's position, size, expansion, picture-in-picture and stacking, the File Bar's
visibility, view and followed terminal, the Areas it folded, and its preview.

- **A person moves a content or Tab:** the window that moved it shows it; other windows keep showing
  what they showed, unless that very item left, which shows its neighbor.
- **An Agent adds a content:** a new Panel, Tab or floating window shows it, since it holds nothing
  else. Joining an existing Panel or floating window changes no window's view: the content arrives
  as a background tab with an Agent mark, and the receipt says so.
- Focus never moves without the person, and keys go only to a visible terminal: a window's keys
  follow the terminal identity, so a terminal moved elsewhere stops taking that window's keys, and a
  composition in progress is cancelled rather than committed anywhere.
- A floating window a person creates in one window appears in the others as picture-in-picture, so
  it covers nothing there; one an Agent creates with `--placement float` appears normally.

## Areas

- An Area of Tabs has its own Tab row with Tab Groups, pinned Tabs, `+` and the new-Tab menu. With
  two or more Areas, the focused one draws a focus-colored line under its Tab row; others are not
  dimmed. Dividers between Areas resize as Panel dividers do, and the ratios are shared.
- The File Bar's top holds its three view toggles and an Area menu. Each Workspace has one File
  Bar, which no command creates or deletes; a window can only hide it. A new Workspace places it on
  the side the `appearance.file_bar.position` setting names, now the default for new Workspaces
  rather than the device's placement; Workspaces from before read it on the right.
- A new Area comes from dragging a Tab to an Area's edge or from the Tab menu's Move to New Area.
  There is no empty new Area. Areas and Panels have no count limit.
- The Area menu (right-click on the Tab row's empty space, or its `⋯`): Maximize or Restore, Float or
  Put back in layout, Merge into the neighboring Area (Tabs appended in order, groups kept, pinned
  Tabs into the pinned segment), and Close Area, which the last Area of Tabs lacks. The File Bar's
  menu has Float or Put back, Move to the other side and Hide File Bar.
- The Tab menu adds Move to New Area (right, below), Move to an Area (named by the Tab it shows)
  and Float.

### Narrow windows

The layout is shared and screens differ, so a window too small for the layout folds Areas without
changing it.

- Every Area of Tabs keeps today's minimum: 481 px wide and 240 px tall in Desktop, 60 columns and
  12 rows in the TUI. The File Bar keeps its own minimum width, and its width stays each window's.
- Areas shrink in proportion first. When one would fall below its minimum, the File Bar steps aside
  first, as today; then Areas fold, farthest from the focused Area first, until the rest fit. The
  focused Area never folds, and the neighbors take the room. The Sidebar keeps today's rule.
- Folded Areas become a row of names at the start of the top-left Area's Tab row, each named by the
  Tab it shows with its Agent state. A press shows that Area over the whole layout until pressed
  again or focus moves; the region cycle stops on folded Areas too. Attention marks still appear.
  A wider window unfolds them, with nothing to remember.

## Panels and contents

- **Title bar.** A Panel with one content looks as today: a title bar only when the Tab has several
  Panels or the terminal runs on another machine. With two or more contents the title bar becomes a
  row of tabs, even in a single-Panel Tab. Each tab shows the kind's icon (an Agent's state glyph
  for a terminal running one), the name, `@machine` when it differs from the Panel's, a close
  button on hover or when shown, a dot for unsaved changes, and an Agent mark while an Agent
  operates the page. The shown tab uses the canvas surface and primary text, the others secondary
  text. Too many tabs shorten names first, then show "N more", which lists every content. The Panel
  menu button stays at the right; there is no `+` in the row.
- **Menus.** A content tab's menu: Move to (New Tab, Floating Window, Split Right, Split Down, Merge
  into a Panel of the Tab, Move to another Tab, Move to an Area), then the kind's own rows (a page's
  Open in System Browser, Copy URL, machine and profile; a file's Reveal in File Bar), and Close
  Terminal, Close Page or Close File last. The Panel menu keeps Rename, Maximize or Restore, Split
  and Close Panel, and adds Float Panel and New in This Panel (terminal, page, open file). Copy
  names the content it acts on and never says "tab" for a Panel's tab.
- **New page entry.** `+` still creates a terminal; the new-Tab menu and action search gain New Web
  Page.
- **Switching.** A press on a tab, or `Ctrl+Tab` / `Ctrl+Shift+Tab` in Desktop and `Ctrl+B t` /
  `Ctrl+B T` in the TUI. Child terminals keep their keys. Tab keys, `+` and the TUI's `Ctrl+B c n p
< >` and digits act on the focused Area. A press anywhere in an Area focuses it; Focus Next
  Region (`Ctrl+F6`) visits the Sidebar, the layout's Areas left to right and top to bottom (the
  File Bar included), then floating windows, restoring picture-in-picture and unfolding folded Areas
  on the way; the TUI's `Ctrl+B F` does the same without a File Bar. Directional Panel focus
  crosses into the neighboring Area at an Area's edge. `Ctrl+B Z` maximizes the focused Area in the
  TUI; `Ctrl+B z` stays the Panel's.

### Closing

- Closing a content keeps today's confirmations for a running terminal and an unsaved file; a page
  asks only when the page itself asks to confirm leaving. Closing a Panel, floating window, Tab,
  Area or Workspace closes every content in it, with one confirmation listing what will close;
  unsaved files, pages that confirm leaving and running work are settled first, and a cancel closes
  nothing. A partial failure lists the actual outcome and resends nothing that may have taken
  effect.
- The close key (`Ctrl+Shift+W`, Apple `Cmd+W`) closes, in order: the window's preview; else the
  shown child terminal; else the shown content. Panels, floating windows and Areas close only
  through their named menu rows. A confirmation names its target when it opens and follows layout
  changes underneath, so it never closes the wrong thing.
- A command never discards a person's unsaved edits: `content close` refuses an unsaved file even
  with `--confirm` and says to save or discard it in the window editing it, as it refuses a page
  that confirms leaving.

## Moving

Whatever is dragged is the level that moves: contents and Panels move among Panels, Tabs among
Areas, Areas within the layout. Drop targets show only what the dragged level accepts, so the right
edge of the rightmost Panel and the right edge of its Area never compete.

| Drop target                              | A content or Panel                     | A Tab                         | An Area                 |
| ---------------------------------------- | -------------------------------------- | ----------------------------- | ----------------------- |
| Another Panel's tab row, title or middle | Joins that Panel at the pointer        | —                             | —                       |
| A Panel's edge (a quarter each)          | Splits a new Panel off that side       | —                             | —                       |
| Between two Tabs of an Area's Tab row    | Becomes a new Tab there                | Moves there                   | —                       |
| An Area's middle                         | —                                      | Joins that Area at its end    | Merges: its Tabs append |
| An Area's edge (a quarter each)          | —                                      | Splits a new Area off         | Moves to that side      |
| Resting 0.6 s on a Tab                   | Shows that Tab to drop into its Panels | Reorders as usual             | —                       |
| Resting 0.6 s on a Sidebar Workspace     | Shows that Workspace                   | Same, into that Workspace     | —                       |
| Make Floating Window                     | Becomes a new floating window          | Becomes a new floating window | Floats                  |

- What can be dragged: a Panel's content tab (that content); the Panel title bar's empty space, or
  the whole bar with one content (the Panel); a Tab (with its splits); a Tab Group's name (the
  group); the empty space of a Tab row or the File Bar's top (the Area); a floating window's title
  bar (only moves it on screen); a preview's address-bar handle (its page); picture-in-picture
  (between corners). A Tab drag always moves the Tab; merging a single-Panel Tab into another
  Tab's splits goes through Move to.
- Make Floating Window appears at the layout's top right during a drag; dropping with `Alt` is the
  shortcut. The File Bar accepts no content or Tab, though its edges split new Areas.
- The drop hint covers the target in a translucent accent and names the outcome and its level, such
  as "Split Panel right", "Move to new Area (right)", "Merge into the backend Area" or "Make floating
  window". The dragged tab follows the pointer as a small card; `Esc` cancels, a release in place
  does nothing, and nothing changes owner before release. A cancel after resting on a Tab or
  Workspace restores the original Workspace, Tab, focus and floating windows; a target that
  disappears cancels. Forbidden targets show the not-allowed cursor: the edge of a Panel's sole
  content, a Panel or Area onto itself, splitting a maximized Panel or Area, and floating the last
  Area of Tabs.
- **Move to.** `Ctrl+Shift+M` (Apple `Cmd+Shift+M`, TUI `Ctrl+B .`) opens one menu beside the current
  content's tab listing every destination, each row naming its result ("Merge into the right Panel
  (localhost:5173)"); the first available row is selected, unavailable rows are dimmed with a reason
  ("No Panel on the right"), and Enter moves. With focus on an Area's Tab row it moves the selected
  Tab: to an Area, a new Area (right, below), a floating window or another Workspace, plus Merge
  into a Tab for a single-Panel Tab. The context menu's Move to is the same list. Rows have no
  direct keys.
- Moving to another Workspace keeps a terminal's directory and machine and a page's machine and
  profile. Floating windows never move between Workspaces.
- Two Clients moving the same thing follow today's Panel moves: every move names its source,
  destination and layout revision, and runs only when all three still match; otherwise it reports
  that the layout just changed. A close and a move that collide: only the first stands. A move
  changes only ownership: terminal bindings, child terminals, page instances and open editors are
  never rebuilt.

## Floating windows and picture-in-picture

- A floating window is a floating Area: an Area of Tabs keeps its Tab row and its Tabs' splits, and
  the File Bar can float too. Floating one page makes one Area, one Tab, one Panel and one page,
  whose title bar is its Tab row. Floating windows belong to their Workspace, any number of them,
  and replace the file overlay.
- They come from dropping on Make Floating Window, the menus' Move to Floating Window, Float Panel
  and Float, the preview's Make Floating Window, and an Agent's `--placement float`. A content or
  Panel floats inside a new Tab.
- They stay across Tab switches and hide with their Workspace. An expanded floating window covers the
  layout; switching Tabs restores its size in that window, and so does focusing a terminal it covers.
- The title bar is always shown, holding the Tab row and, on the right, Shrink to
  picture-in-picture, Expand or Restore, and Close Floating Window. Its right-click menu is the Area
  menu plus Shrink, Expand, Put back in layout, Dock into current Tab and New in This Floating Window
  (one new Tab each). Dragging its empty space moves it on screen and never docks it; edges and
  corners resize; a double-click expands or restores; a press raises it.
- Putting back: Put back in layout makes it the layout's rightmost Area at about a third of the
  width, left of a File Bar on the right; a floating File Bar returns to its side. Merge into an Area
  appends its Tabs. Dock into current Tab, only for one Tab with one Panel, adds that Panel at the
  right of the focused Area's current Tab. Restore only resizes; returning to the original place is
  deferred. In a Workspace without Tabs, each becomes the first Tab.
- New floating windows appear where a drag released, or at the layout's right, half its width and
  six tenths of its height.
- Picture-in-picture shows a floating window as a small card in a layout corner, bottom right by
  default, stacking along that corner: a page's last frame with its title and state, a terminal's
  name, Agent state and last line, a file's name and path, and "and 3 more" for several contents,
  shortening the name but never the count. Hover shows Restore and Close ("Close floating window (3
  items)"); a press restores. It belongs to the window that shrank it, changes no terminal size or
  input owner, and draws pages from a still frame, so several cost nothing while pages keep running.

## File Bar

- Its three views stay one unit. A window shows or hides it per Workspace, as today; hiding gives
  its room to the neighbors. It follows the terminal the window focuses in the Workspace, in any
  Area; with only pages or floating windows it follows the window's last terminal there, else the
  Workspace.
- A new file opens where this window last showed a file in this Workspace, in the layout or a
  floating window, so a file dragged into a Panel draws the next one there. Only when that Panel is
  gone does a new floating window open, as the file overlay did. Terminal `Ctrl+click` on a path
  follows the same rule.

## Web pages

These rules ship with [slice 3](#slices).

- **Address bar.** Back, Forward, Reload (Stop while loading, with a progress line), the URL field
  with the Agent mark, `@machine` and the profile button at its end, Pick Element and `⋯`. A press
  selects the URL; Enter opens it. `localhost:5173` and LAN names get `http://`, others
  `https://`. Input that is not a URL: a number 1–65535 opens `localhost:<port>` on the page's
  machine; IP addresses, `[::1]:3000`, LAN names and URLs with a scheme open as typed; anything else
  says "Enter a URL or port". There is no search. `⋯` holds Open in System Browser, Copy URL,
  machine, profile, Developer Tools, Open or Close Debug Connection, Zoom and Find.
- **Keys** while a page has focus: `Ctrl+L`, `Alt+←` / `Alt+→`, `Ctrl+R` / `F5`, `Ctrl+F`, `Ctrl+=` /
  `Ctrl+-` / `Ctrl+0`, with `Cmd` on Apple. Orchbee's global shortcuts still work.
- **Errors** show as an in-page card: unreachable ("localhost:5173 on devbox isn't responding",
  Retry, Change Machine), machine disconnected (Connect), certificate errors that a person, never an
  Agent, may accept for that site and certificate only, crashed or unresponsive pages (Reload,
  Close Page; the terminal is unaffected), and HTTP authentication, which only a person answers
  (an Agent's command reports `auth-required`).
- **Containment.** Pages get no Orchbee bridge; navigation, redirects, frames, external protocols,
  downloads and new windows follow Electron's security guidance. Permission requests (camera,
  microphone, notifications, location, clipboard) ask the person in a bar naming the site and
  machine, also for pages an Agent opened, and last for that page instance only; hidden pages get
  nothing silently. Downloads go to this computer's Downloads folder with a progress line and no
  notification unless they fail. File uploads use this computer's file chooser.
- **New windows.** `target=_blank` and `window.open` open a new page in the same Panel with the same
  machine and profile. A sized `window.open`, as third-party sign-in uses, opens over the page,
  which stays alive and receives the result; in a preview it stacks inside the preview. Sites that
  refuse embedded sign-in say why.
- **Leaving.** When a page asks to confirm leaving, every action of a person that would remove or
  reload it asks "Leave this page?" first: closing it or its Panel or floating window, a preview
  closing or being replaced, changing machine or profile, clearing logins, switching Sessions and
  installing an update. An Agent's `content close`, `browser set-machine`, `browser set-profile`
  and `browser navigate` report `page-unsaved` instead.
- **Machine.** A page's machine decides where `localhost`, `127.0.0.1` and LAN names point, and the
  whole page goes out through that machine; this computer uses no proxy. Remote pages carry their
  TCP requests over the machine link, with WebRTC limited to the proxy so no UDP leaves locally. A
  page opened from a terminal uses that terminal's machine (a child terminal's own); a page opened
  from a page keeps its machine; a new blank page takes its Tab's machine, else its Workspace's, and
  its address bar shows the machine and profile from the start; an Agent's page takes its
  terminal's machine unless `--machine` says otherwise. Changing machine reloads the same URL there
  in a new page instance with the same identity, ending its debug connection and pending
  operations and invalidating element references. A disconnected machine shows "devbox
  disconnected" and never falls back to this computer. `@machine` is hidden only when both the
  page and the Workspace are on this computer.
- **Profiles.** A profile is a set of logins: cookies and site storage, with no distinction between
  people and Agents. Every page starts in Default; people create named profiles to sign in to one
  site with two accounts; Temporary is blank each time, shared with the pages opened from it, and
  erased when they all close. A new page keeps its opener's profile; from a terminal, a blank page
  or an Agent without `--profile`, it takes Default. Profiles belong to the Session, and logins are
  stored per machine in Desktop: one partition per profile and machine, named by the profile's
  identity, Temporary in memory. Moving a page keeps its profile. Named profiles keep their logins
  across restarts; Temporary pages are never written to the checkpoint.
- **Profile button.** At the URL field's end, after `@machine`: a person icon, with the name when not
  Default ("Temporary" for Temporary). Its menu lists profiles with a check, New Temporary Profile,
  New Profile… (an in-place field refusing empty names, case-insensitive duplicates, Default,
  Temporary, control characters and line breaks), Delete on hover with an in-menu confirmation
  ("Delete profile admin? Its logins on every machine are cleared."), refused for a profile in use
  with the pages using it listed, and Clear Default's Logins… for the page's own profile. Default
  cannot be deleted; renaming is deferred. Switching reloads the same URL with the new profile.
- **No control handoff.** People and Agents act at any time; a mark shows "claude is operating" in the
  address bar and the Agent's state glyph on the page's tab, naming the Agent of the terminal the
  command ran in (or "external program"), until 3 seconds after the last operation, or "Debug
  connection open" while one is. A press on the mark goes to that Agent's terminal.
- **Pick Element.** In selection mode the hovered element is highlighted with its tag and size, and
  presses do not reach the page; `Tab` / `Shift+Tab` move among interactive elements, Enter picks,
  `Esc` leaves. A pick offers "Send to…" listing the Workspace's Agents, most recent first, and Copy
  Reference. Sending inserts a reference into the Agent's input without Enter, such as
  `[@content:0x6 · localhost:5173/login @devbox · admin · @e12] button "Sign in" (main > form > button)`,
  after checking the Agent is still at its input; otherwise it offers Copy Reference and never types
  into a shell. Element text is one line of at most 80 characters with control characters,
  newlines and escapes removed, without sensitive input values, and URLs lose their query and
  fragment. A page in a preview first moves beside that Agent; focus then goes to the Agent's
  terminal. `@e12` is valid for that page and load; after a reload it asks to read again.
- **Terminal URLs** keep today's link action: hover underlines, a plain click shows an action bar
  (Open Link, Open in System Browser, Copy Link), and `Ctrl+click` (Apple `Cmd+click`) opens the URL
  in the preview, on the terminal's machine. Open in System Browser is unavailable for a remote
  terminal's `localhost` ("The URL is on devbox"). File paths keep opening files.
- **Preview** (like Arc's Peek): about 80% of the layout over a dimmed layout, with the page's
  address bar and Make Floating Window, Make Floating Window and Shrink, Put in Panel Beside, Open
  in New Tab (in the Area of the opening terminal), More and Close. A press outside closes it and
  still takes effect, except on the dimmed layout, which only closes it; the close key closes it
  wherever focus is, and `Esc` when focus is outside the page. The page is released without asking
  unless it confirms leaving. One preview per window; a person's new one replaces it, and an
  Agent's `--placement peek` reports `peek-busy` while a person is using it. Links open inside the
  preview with Back. Make Floating Window keeps its place, size and document. Other Clients cannot
  see a preview; `workspace layout --client` can.

## Agents and the CLI

Commands follow the [command surface](../../docs/cli/command-surface.md): resources with reused
verbs, `@kind:0x…` identities, `--format json` and `orchbee --skill`. Names below are provisional
until the grammar table holds them.

- **`orchbee browser open <url> [--placement beside|tab|float|peek] [--area a] [--panel p]
[--workspace w] [--machine m] [--profile p | --temporary] [--focus] [--client c]`.** `beside`, the
  default in a terminal, follows the split structure, not screen geometry: a sole Panel to the
  caller's right holding only pages or files receives the page; otherwise the caller's Panel splits
  to the right; a Panel too narrow to split adds a Tab after the caller's, saying so. A right-hand
  terminal is never covered, the same Agent's next page lands in the same Panel, and the preview's
  Put in Panel Beside uses this rule. `tab` adds a Tab after the caller's, or at the end of
  `--area`; `float` adds a floating window in the caller's Workspace; `peek` opens a preview only in
  a Desktop window (`--client`, or the only ready one; else `no-client`), never in the TUI. Outside
  an Orchbee terminal a target is required; a stale caller is an error, never the focused place.
  Focus stays unless `--focus` with `--client`, and a page an Agent clicks must give focus back.
  Receipts give the page's identity, its Panel, Tab and Area, machine and profile, what was created,
  where it shows ("in the background" when it joined a Panel) and whether focus moved. Without a
  running Desktop a page is placed and loads when Desktop opens; operations report
  `desktop-not-running`, and states read placed, waiting for Desktop, loading, ready or failed.
  While Desktop shows another Session, that Session's pages stop and their operations say so.
- **`orchbee workspace layout [<workspace>] [--client c]`** shows the whole Workspace: the Area
  split tree, floating windows, the File Bar, each Area's Tabs with groups, each Tab's splits and each
  Panel's contents, the caller's own content, and the ready windows. `--client` adds that window's
  view: shown Tabs and contents, focus, maximization, folded Areas, File Bar state, floating window
  geometry and modes, its preview, what is selected versus actually visible, which window types into
  each terminal, sizes, ratios and the layout revision. JSON schema `orchbee.workspace.layout`.
- **`orchbee content move <c> (--into-panel p [--index n] | --into-tab t [--target-panel p
--direction d] | --new-tab [--area a | --workspace w] | --float)`**, **`content focus <c>
[--client c]`** and **`content close <c> --confirm`**. `--new-tab` without `--area` stays in the
  content's Area; with `--workspace` it goes to that Workspace's first Area of Tabs. `terminal
close` still closes child terminals. Tab and Area moves have no commands yet; `tab` commands act on
  the caller's Area, else the first Area of Tabs.
- **`--panel` as a terminal** keeps naming a Panel's terminal while it has exactly one; with several
  it reports ambiguity listing each `@terminal:` identity, and with none it reports that the Panel
  has no terminal. Child terminals stay addressable by their own identity.
- **Page operations:** `browser list`, `browser get`, `browser read [--source snapshot|text|console]`
  (a snapshot numbers interactive elements `@e1`…), `browser screenshot --output <file>` (written on
  the caller's machine), `browser send` (one action: click, fill, type, key, hover, select, scroll),
  `browser navigate`, `browser wait`, `browser set-machine`, `browser set-profile` and `browser
profile list`. Element references bind to a page, a load and a read, and report "read again" when
  stale; an action whose result is lost reports an unknown outcome and is never retried. URLs in
  layouts, status lines, cards, diagnostics and exports lose query and fragment; diagnostics and
  exports carry no titles or console text; `browser get` gives the full URL.
- **Debug connection.** `browser cdp start <page>` returns a `ws://127.0.0.1:<port>/<token>/…` browser
  endpoint that exposes only that page, plus a Bearer header; nothing listens until then. The token
  is random per start and ends with the page, Desktop, `cdp close`, a machine or profile change, a
  closed preview, a person closing it, a Session switch or an update, dropping live connections.
  It accepts only local requests without an `Origin`, and the relay passes only the commands that
  page needs, refusing partition-wide cookie and storage reads, other targets, upload paths and
  browser-level commands; negative tests prove each refusal. Anyone who can run `orchbee` may open
  one, as any program that can call the Session's API may operate any page: across Workspaces,
  from remote terminals through the relay, and with any profile's logins.

## TUI

The TUI ships with each slice: terminals take the full layout, and files and pages show as cards.

- Each Area of Tabs has its own Tab row; the focused one uses the focus color; dividers separate
  Areas. No File Bar is drawn, as if each window hid it. Narrow screens fold Areas as above, with
  the names first on the top line.
- Several Panels embed their content tabs in the Panel's top border where its name is today, the
  shown one in bold on the gray surface (the focus color in the focused Panel), the others in the
  secondary color, overflow as `…`. A single Panel with two or more contents gains a tab line on top
  without `[+]`. A right-click on a tab opens the Move to list plus Close.
- A page's card shows its URL and machine, title and non-default profile, the operating Agent,
  "Pages show only in Desktop.", Show in Desktop and Copy URL; a file's card shows its path,
  machine and unsaved state with Open in Desktop and Copy Path. Show in Desktop is dimmed without a
  running Desktop.
- Floating windows are framed boxes over the layout, like plugin popups: rounded corners, the Tab
  row as title with `[_]`, `[□]` and `[x]`, dragged by the title and resized at the bottom-right
  corner, keys going to the box with focus. Picture-in-picture is a box of about 32 × 4 at the
  bottom right with name, state and last line. A preview is a box with the card and the hints
  `Enter Put in Panel Beside · f Make floating window · t New Tab · d Preview in Desktop · Esc
Close`. Compact and smaller screens show floating windows expanded and picture-in-picture as a
  status-line mark.
- Drag targets match Desktop by level, with the target's border in the focus color and the status
  line reading "Release: Move to new Area (right) · Esc Cancel".

## Wire contract and compatibility

- **Capability.** A Client that lists `workbench-areas` in its `client-server` handshake receives
  the Area layout and Panel contents; web pages add their own capability with slice 3. A Server
  sends the new shapes only to Clients whose answer lists it, and Clients render what a Server
  without it sends exactly as today.
- **Panel spelling.** A Panel whose only content is one terminal keeps today's spelling
  (`primaryPresentation`, `childPresentations`); any other Panel spells `contents`. Bindings accept
  both and encode that canonical form, so every document valid today stays valid and canonical.
- **Layout.** A Workspace gains `layout`: the docked Area split tree (Areas of Tabs by their Terminal
  Context identity, the File Bar, and splits with ratios) and the floating Areas. A Workspace's
  `terminalContextId` names its first Area of Tabs in the docked tree, left to right and top to
  bottom. A Server with the capability sends `layout` for every Workspace.
- **Earlier Clients** see a projection the Server derives: each Workspace's first Area of Tabs only,
  each Panel's first terminal, Panels without a terminal removed from their splits, Tabs without one
  removed. The Server keeps a matching publication journal for them, derived from consecutive
  projections, so their deltas apply exactly. It refuses an earlier Client's destructive operation on
  a Panel, Tab or Workspace that holds what it cannot see.

## Persistence

- The checkpoint moves to version 3 with Panel contents, file contents (path and machine, never
  text or unsaved state) and each Workspace's layout. A migration step reads version 2: each
  Workspace becomes one Area of Tabs with the File Bar on the right, each Panel one terminal
  content.
- Each window's file overlay, kept in browser storage, becomes a floating window of its Workspace
  the first time that window connects to a Server with the capability; its per-window state
  (position, size, expansion, picture-in-picture) moves to the floating window's per-window
  record. After a restart floating windows open as picture-in-picture and the terminal takes the
  keys first, as the file overlay does today.
- Layout templates and exports carry Areas but never logins, previews, debug tokens or unsaved
  text.

## Embedding

Slice 3 starts by measuring `<webview>` and `WebContentsView` in one scenario: a person composing
Chinese in a terminal while an Agent clicks and types in a page, then moving focus, plus covering by
floating windows, dragging, hiding and reloading. The one that keeps terminal input from crossing
or dropping wins; if only `WebContentsView` does, a covered page shows a still frame. Either way,
page state, login storage, proxying and debug connections live in Desktop Main behind one display
abstraction, so the choice can change.

| Event                  | `<webview>`                            | `WebContentsView` |
| ---------------------- | -------------------------------------- | ----------------- |
| Move within a window   | Keeps the page                         | Keeps the page    |
| Window document reload | Reloads the page                       | Keeps the page    |
| Desktop update         | Reloads the page                       | Reloads the page  |
| Hidden to the tray     | Keeps running                          | Keeps running     |
| Quit                   | Closes; the layout reloads it next run | Same              |

An update reloads pages in the new version without restarting Desktop, ends the old relay and
machine channels and their debug addresses, and leaves terminals and unsaved files in place.
Restoring a Session loads only visible pages; hidden pages paint and run timers slowly unless
debugged or operated; a machine's page channel closes about 10 seconds after its last page; nothing
stays resident for pages.

## Slices

Each slice is usable on its own, with the GUI and the TUI together.

1. **Foundation.** The model in one step (Workspace, Area, Tab, Panel, content), Panels stacking
   contents with terminals and files as peers, floating windows that hold any content in place of
   the file overlay, picture-in-picture, the CLI's `--panel` rule, the checkpoint migration and the
   compatibility projection. Screens keep one Area of Tabs beside the File Bar.
2. **Areas.** Several Areas, the Tab and Area moves and menus, the File Bar moving and floating,
   and folding in narrow windows. The owner chose this before web pages.
3. **Web pages.** The embedding measurement, the preview, page contents, the address bar, machines
   and profiles, then the Agent commands and the debug connection.

## Decided trade-offs

Each replaced an alternative the owner considered; keep them.

1. Terminal links keep the existing link action and open URLs in the preview, without sorting URLs;
   the system browser sits in the action bar.
2. Any program that can call the Session's API operates any page; a debug token reaches only its
   page.
3. `--panel` reports ambiguity or no terminal; `tab` commands act on the caller's Area; `content` is
   a new resource.
4. Areas and Panels have no count limit; windows fold Areas that do not fit.
5. A URL typed into a new blank page uses its Tab's machine (else its Workspace's); an open page
   keeps its own.
6. Drops follow VS Code (middle merges, edges split) plus a visible Make Floating Window target,
   with `Alt` as its shortcut.
7. Switching Tabs leaves floating windows as they are; an expanded one returns to normal size.
8. `@machine` in the address bar hides only when both the page and the Workspace are on this
   computer.
9. An Agent's `beside` follows the split structure: a sole right Panel holding only pages or files
   receives the page; otherwise the caller's Panel splits right, also in floating windows.
10. Without a running Desktop an Agent's page is only placed and loads when Desktop opens; no
    hidden browser starts.
11. A press outside the preview closes it and releases the page without asking, unless the page
    confirms leaving.
12. The address bar has no search: a bare number is a port, anything else not a URL is refused.
13. A profile in use cannot be deleted.
14. An Agent adding a page to an existing Panel only adds a background tab with its mark.
15. The first CLI covers what Agents need: `workspace layout`, the four placements, `content move`,
    `content close` and the basic page commands.
16. Narrow windows fold only the Areas that do not fit, farthest from focus first, after the File
    Bar steps aside.
17. A Tab drag always moves the Tab; merging a single-Panel Tab into another Tab goes through Move
    to.
18. `appearance.file_bar.position` places new Workspaces' File Bars; earlier Workspaces read it on
    the right.
19. The focused Area is marked by a focus-colored line under its Tab row; other Areas are not
    dimmed.

## Deferred

A custom dashboard, profile renaming, Agent conversations and plugin pages as contents, page
thumbnails in TUI cards, opening a remote `localhost` in the system browser, returning a floating
window to its original place, one page pointing `localhost` at two machines, two Workspaces in one
window, several File Bars, other Area kinds, a TUI File Bar, Tab and Area commands, docking a
floating window by dragging it to an edge, `panel move` floating or merging, `float` commands,
`--new-workspace` and `--into-float` for contents, split placement, network logs, full-page and
element screenshots, network-idle waits, profile commands, live picture-in-picture, operation
descriptions and outlines on pages, files in the preview, direct keys in Move to, a Panel `+`, an
empty Workspace's create button, download notifications, reopening a closed preview and Agent file
uploads.
