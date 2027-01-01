# File Bar

The File Bar is a column with three views, Explorer, Search and Source Control, and the file overlay
is the surface above the terminal area that shows the files they open, in one row of tabs. Both are
this Client's view of the active Workspace: Workspaces, Tabs and Panels stay with the
[Workbench](workbench.md), and every file, Git, search and history effect runs in
[`orchbee-files`](../../orchbee-files/README.md) on the machine that holds the directory. The window
owns only its file tabs, its layout and the text not yet saved.

## What specifies the behavior

Visual Studio Code without extensions, at commit `ef5ca45a6e545e4767e0117905ee9d6120b86e11`,
specifies behavior, menus, keys, defaults and English copy, apart from the
[differences](#differences-from-vs-code) and what is [out of scope](#out-of-scope). Its source is
read and never vendored, nothing is imported from undocumented `monaco-editor` modules, and a module
whose algorithm follows VS Code's closely carries VS Code's license in its `NOTICE.reference`. The
`vscode-*.json` fixtures hold what that commit does with their inputs, so moving to another commit
means generating them again, outside this repository.

## Look

VS Code specifies none of the look. The views are drawn in the product's own forms: rows, section
headings, row-end marks, fields and buttons follow
[List rows, section headings, and labels](../../../docs/frontend/visual-foundations.md#list-rows-section-headings-and-labels),
menus follow [Menus](../../../docs/frontend/menus.md), and every color is one of the product's roles.
What a module keeps of VS Code's numbers is behavior: the indentation a level, how a graph's lanes
are laid out, which rows stick.

A path's Git state shows as a letter at its row's end, and in the Explorer and the open editors on
its name too, in `--ob-sys-color-git-*`. In the default themes these are as light as muted text:
new and added paths share a green, deleted and conflicting ones a red, the colors a count of lines
takes. A named theme supplies its own.

A file in Staged Changes or Changes shows how many lines it adds and removes before its letter, as a
commit's files do in the graph. A file staged and then changed again counts each change in its own
row. Counts come after the rows and move none of them, and again after every status while the view
shows; a picture, a conflict, a submodule, a folder and what the
[service leaves out](../../orchbee-files/README.md#git) show none.

The Search view's boxes start where its title and the rows' names start and end where the tiles
end, with Toggle Replace before them in the rows' chevron column. Its tool for the results' layout
carries the picture of the layout its press gives, as its name does, where VS Code draws the one
that shows.

### History lanes, commit dots and labels

Source Control's graph sets how a history is drawn, and every other history, such as
[Git Graph](git-graph.md)'s, follows it:

- **Colors.** A lane takes one of `--ob-sys-color-git-graph-*`: `current` for the branch checked
  out, which is the product's own blue, `remote` and `base` for its upstream and its base branch, and
  `lane-1` to `lane-5` for the others. In the default themes the lanes are as light as one another,
  so that a thin line reads as well on either background; only `base` is stronger, which keeps it
  apart from the orange lane beside it.
- **Lane.** A round line `1.5px` wide in its lane's color, the line the product's icons are drawn
  with; the lane that leads to an expanded commit's files is `3px`. A lane is one unbroken line from
  row to row, whatever the rows' height: Source Control lays its lanes out as VS Code does, `11px`
  apart in rows of `22px`, and stretches them to the list's row.
- **Commit dot.** A disc `8px` across in its lane's color, with `2px` of clear room around it where
  the lanes stop. The commit checked out is a ring `12px` across, a merge a dot in a ring, and
  incoming and outgoing changes a dashed ring. A dot does not change under the pointer; its row's
  tile does.
- **Label.** A branch or a tag on a commit is the label of the visual foundations: a pill tinted
  with a sixth of its lane's color, its icon in that color and its name in the primary text role. The
  branch checked out is known by the blue of its icon, and its commit by the ring and a medium
  subject; no label is a block of its color.

## Module boundaries

- `code-editor/` alone imports `monaco-editor`, and is reached only through its lazy loader; no store
  holds a Monaco object.
- `file-session/` declares the ports, resource identity and error codes, and holds no React state.
  Views and the overlay reach files only through it; its adapters are in
  `workbench-client/server-workbench/file-session/`, and in `desktop-client/file-host/` for what the
  person's computer does.
- A resource is its machine and the key the backend gives it. Nothing derives identity from a path's
  text, because only the backend knows how that machine compares names.
- `virtual-tree/` knows nothing of files or Git, and `file-timeline/` reads no Git: Source Control
  supplies its commits.
- Views open files through the overlay's Actions and never reach into the overlay.

## Where it is offered

Every Desktop window offers the File Bar. A Web Client loads none of it, registers none of its
Actions, lists none of its shortcuts or settings, reads none of its storage, opens no session, and
keeps the host's behavior for terminal file links. Where it is offered, the capabilities the
Session's Server lists decide what it can do: `files`, `files-edit`, `files-search`,
`files-history`, `files-line-counts` and `files-graph`
([Server](../../orchbee-server/README.md#file-bar)).

## Host and loading

The host is the Workbench's one entry to the code it runs for the File Bar.
`src/workbench/file-bar-host/` holds that code, and the rest of the application reaches it only
through `loadWorkbenchFileBarHost()`, which loads it as a chunk of its own together with what it
imports, and through type imports, which leave no code behind. The Server file sessions load the same
way through `loadServerFileSessions()`, the File Bar's views through `loadFileBar()` the first time
a window shows the File Bar, and the overlay's components through `loadFileOverlay()`.

A window that offers the File Bar awaits the host and the sessions before it builds anything that
lists, opens or shows a part of it. Settings' shortcut list, Action search, focus routing and keyboard
scopes therefore all have the File Bar or all lack it. The Workbench reads the host once, when it
mounts, and calls its `useView` Hook on every render or on none.

New code that the Workbench runs for the File Bar goes in the host, or in a module that the host or
the File Bar's views load. The Workbench keeps only the layout that gives the File Bar, its overlay
and its button their places, and the rest of the application imports no more than the host's types.
A workspace package's code that only the File Bar uses comes through a package entry that nothing
in the main bundle imports, as the file icons come from `@orchbee/ui/file-icon`: a bundle keeps a
module whole, so once the main bundle imports a module for anything, every export the host uses
from it stays there too.

## Main bundle cost

Every distribution loads the same main bundle, the scripts and stylesheet that `index.html` names,
so every window carries what the File Bar adds there before it first shows the File Bar. That share
stays as small as the File Bar's lazy chunks allow, without a fixed ceiling: new File Bar code goes
into those chunks. [`attribute-main-bundle.mjs`](../scripts/attribute-main-bundle.mjs) measures what
remains: it builds the app for production with hidden source maps, which leave every file as the
release build writes it, maps each byte of the main bundle to its source line, gives each line
changed since the baseline to the commit that last changed it, and prints each group of those lines
with the gzip size it adds.
The File Bar's baseline is `721b471ed`, the parent of its first commit. `--shared` counts apart the
File Bar's improvements to shared systems: keyboard scopes and `Mod+K` sequences, scoped shortcuts
in Settings and storage, quick input sessions, and notification cards. `--other` takes the commits
of other features, which a new measurement adds from the list of commits it prints:

```sh
pnpm --filter "@orchbee/web^..." build
node apps/web/scripts/attribute-main-bundle.mjs --baseline 721b471ed \
  --shared 651303768,a5ebd9a03,98209e3b0,c9bfb1168 \
  --other 2ed28e713,19c6e46c4,16cdddf47,ab1bf8841,8ac1076d7,22169b705,56f1ff460,7605cda31,409ed1dbe,38b663f3f,25139c5db,b1a2f1024,8197dfa61,d8ed79c70,50fba1417,be61490e0,1b0e9af64,64b893142,a9f2b7e28,e063784fb,27eae6bcc
```

The baseline row builds `721b471ed` with its `@orchbee/i18n` built as the measured commit builds it,
so neither side carries translator descriptions.

| Main bundle scripts, measured at `79e3da8bd` | Raw         | Gzip        |
| -------------------------------------------- | ----------- | ----------- |
| At the baseline                              | 3,404,542 B | 933,757 B   |
| At `79e3da8bd`                               | 3,812,983 B | 1,027,498 B |
| File Bar lines                               | 298,375 B   | 64,459 B    |
| Shared improvements                          | 17,494 B    | 4,781 B     |
| Other features                               | 48,457 B    | 12,521 B    |
| Growth that no changed line carries          | 44,115 B    | 11,823 B    |

Growth that no changed line carries is the rest of the difference from the baseline: longer module
IDs, the loader's map of the new chunks, and parts of older modules that new code started to use.
The File Bar's message domains add 51,533 B gzip of its lines because `@orchbee/i18n` carries
every domain in one module. The rest is code that every window loads at its start although only
the File Bar uses it: the Workbench's places for the File Bar, its toggle and the File Bar's
Action IDs (5,314 B), Desktop's clients of its file host and downloads (2,803 B), the File Bar's
settings page (1,368 B), the hover card, menu and icon changes in `@orchbee/ui` (1,249 B), the
multiplex's check of `files` records, which every Desktop carrier negotiates (968 B), the Desktop
file host's contract (497 B), the scoped shortcut overrides in Settings (409 B), and settings keys
and wiring under 400 B a group (1,497 B). Each group is measured alone. The main stylesheet grew
from 72,512 B to 78,853 B gzip.

## Measured performance

Measured up to `5e7b91536` in a Desktop development window of 1600×1000 with the production web build
at 60 Hz, on a Ryzen AI 9 HX 470 under Windows 11. The backend is a development build, so what waits
for it takes longer than in a release. A scroll frame is one frame's script, at the median of a run
at each of the speeds its row names; the trees' [target](virtual-tree.md#performance-targets) for it
is 4 ms.

| What                                                          | Measured                                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| The File Bar, the first time in a window; later               | 149–190 ms; 100–118 ms                                                           |
| A small file, the first time, with Monaco; later              | 109–126 ms to paint; 86–97 ms                                                    |
| A folder of 10,000, listed; expanded again                    | 156–169 ms; 8–15 ms                                                              |
| A folder of 100,000, listed; expanded again                   | 1.25 s, its last task 280–290 ms; 13–16 ms                                       |
| Its scroll frames at 22, 220 and 1,100 px                     | 2.0, 2.4 and 3.1 ms, 3.6 ms at most                                              |
| Select All in it; a find keystroke                            | 20–31 ms to paint; 10–16 ms                                                      |
| A refresh of it with every tenth renamed                      | One task of 106–167 ms                                                           |
| 5,000 changes of a Workspace first shown                      | 330–374 ms to the first rows                                                     |
| Their scroll frames at 22, 220 and 1,100 px                   | 1.7, 2.4 and 2.8 ms, 4.6 ms at most                                              |
| Their refresh with every tenth changed                        | 1.0 s to the rows, no task over 68 ms                                            |
| 10,000 changes, the most listed                               | 0.5 s to the first rows; frames of 1.4, 2.0 and 2.6 ms                           |
| 20,000 search results                                         | 0.2–0.4 s to the first rows, 0.4–0.7 s to the end                                |
| Their scroll frames at 22, 220 and 1,100 px                   | 2.2, 2.6 and 4.1 ms as a list; 2.3, 2.7 and 4.1 ms as a tree                     |
| Quick Open over 110,000 files                                 | 57–90 ms to open; 16–32 ms a key; results 31–112 ms after it, no task over 50 ms |
| A file of 1, 10 and 20 MB                                     | 137–160, 455–710 and 436–464 ms to paint                                         |
| Typing in one                                                 | 24–32 ms to paint, 48 ms at most                                                 |
| A switch among 50 file tabs                                   | 37–45 ms to paint                                                                |
| A Markdown preview of 100, 300 and 900 KB                     | 82–105, 98–115 and 190–229 ms to paint its start                                 |
| The rest of it                                                | 0.2, 0.3 and 3.8–4.2 s to show, no task over 101 ms                              |
| The 900 KB one opened at its end                              | 1.4–1.5 s to show there, no task over 97 ms                                      |
| Its scroll frames at 22 and 220 px; a find keystroke          | 2.8 and 2.7 ms, 5.5 ms at most; 40–72 ms to paint                                |
| A multi-diff of 300 files, the first time, with Monaco; later | 1.5–1.7 s; 0.4–0.5 s to paint                                                    |
| Its scroll frames at 22, 110 and 440 px                       | 1.4, 2.1 and 7.9 ms, 33 ms at most as editors appear                             |
| What it shows once a fast scroll ends                         | 0.3–1.2 s to fill, where Git takes 0.1–0.2 s to start and answer                 |
| Typing in it                                                  | 24–32 ms to paint, 80 ms at most                                                 |

- Scrolling a tree of any of these forces no layout and starts no task over 50 ms. A frame takes
  0.5 ms more while the pointer rests over the rows.
- While a terminal prints without a pause, a switch of views, a file opened in the overlay and typing
  there resize no terminal; hiding or showing the File Bar resizes it once.

## Workspaces and sessions

- A Workspace whose files nothing has shown in this run costs nothing: no session, Git read or
  prefetch. The File Bar therefore starts hidden, and the session waits for the first display; a File
  Bar restored as docked and an overlay restored with its tabs are displays. From then on the
  Workbench holds the session the File Bar shows while the Workspace is active, for the editors and
  Source Control's questions and notices, also while both hide. As another Workspace becomes active,
  the session stays open for what the File Bar remembers and follows nothing.
- The File Bar follows the terminal this window focuses in the active Workspace: the one the focused
  Panel shows in the Area of Tabs the keys act on, or, while that Panel shows a file or a web page,
  the last one it followed, as long as the Workspace holds it. It keeps to it while the keys go
  elsewhere and remembers it for each Workspace, so two windows of one Workspace may show different
  files. It shows that terminal's files, on the machine that runs it and rooted where it stands, in a
  session of its own, which a Server without `files-terminal` cannot open; there it shows the
  Workspace's. The terminal in the leading Panel of the Workspace's first Tab, on the Workspace's own
  machine, is the one its current directory follows, so the File Bar shows the Workspace's own session
  for it.
- Views, tabs, terminal file links, Quick Open and Search's Files share those sessions through one
  `FileSessionRegistry`; a session opens on its first hold and closes on its last release. Quick
  Open and search editors read the Workspace's own files whichever terminal the File Bar follows.
- What the File Bar showed of a Workspace's files, or of a terminal's, shows again in its first frame
  as it was left, whichever way it went: the Explorer's tree, the Changes, the graph of commits, the
  timeline and a search's results, with their folds, choice and scroll place. Each is read again
  behind that, where what turns out the same is not drawn again, except a search's results, which
  stay what the search found. `FileBarPlaces` remembers them as data and state, never as open views:
  while nothing shows a place, it follows no stream and its machine watches no folder for it. Only
  the roots of the four places shown last in the active Workspace stay followed.
- Beside the place shown, the twelve shown last are remembered until the window goes, with 16 MB of
  trees, changes and graphs together, the one shown longest ago going first. A place keeps four
  repositories' graphs, five timelines with 500 items together, and a tree of up to 6 MB. Eight
  searches stay, with 10,000 results together.
- A place never shows another's rows as its own. It starts afresh once its machine changed, its
  Workspace stands in another folder than it did, or its root moved while nothing showed it. Where a
  terminal stands only its machine knows, unless it is the Workspace's first one, so a terminal shown
  again after another Workspace waits until its machine says that it stands where it did: one round
  trip, and after a second it starts afresh.
- A Workspace's session follows the machine that holds the Workspace's files. A Workspace that
  changes machine lets go of what it loaded and was granted on the old one and lists its root on the
  new one. When a machine connects again, or the process serving its files ends while the Session
  goes on, the session opens its root and Git again and asks again for what it was granted. What
  depends on the machine, such as the Explorer clipboard, how large a file opens without asking and
  what the device keeps, follows it.
- A Workspace whose machine was deleted has no files to show and holds no session. In place of its
  views the File Bar says `This Workspace’s machine was deleted.` and offers
  `Move to another machine…`, which opens the Workspace's Change machine list. The views stay
  mounted but hidden, so switching to another Workspace shows them as they were.
- Each Workspace has one file overlay, which lives as long as the Workspace, and only the active
  Workspace's shows.
- The root is where the followed terminal stands, which the Server follows from the directory it
  last sampled from that terminal; for the Workspace's own session it is the Workspace's current
  directory, which only decides where a new Tab starts. A root move never clears the tree: the
  previous one stays until the new listing arrives.
- A file's text belongs to the machine that holds it, not to the terminal its tab was opened through,
  so what becomes of a tab never depends on whether the window was reloaded. On the Workspace's
  machine every tab reads and saves its file through the Workspace's own session, which asks for that
  one file wherever it lies, as for a restored tab, and again after the machine reconnects or its
  file service restarts. A terminal that closes therefore takes nothing from its tabs: not their
  unsaved text, their undo steps or a save still running.
- On another machine the tabs read and save through a terminal of the Workspace there, a child
  terminal where no main one runs there, and once that one closes through another one there that a
  Panel's file or a tab goes through. With none left a tab says that the file is no longer available
  here, and nothing falls back to another machine. Unsaved text stays in its tab all the same, as does
  what a diff compares it with, and can still be saved until the window's connection or the file
  service there ends.
- What only a terminal's own scope serves goes through the terminal a tab was opened through while
  that is open, and through the session that reads the tab's file from then on: Git Output,
  breadcrumbs, links in its text, the images of a Markdown text outside its own folder, the [files
  of an HTML page](html-preview.md#what-a-page-reaches), Copy Relative Path and the folder Save As
  starts in. A Panel's content on the Workspace's machine names no terminal, so there all of it goes
  through the Workspace's session.
- A tab's Git is that of its own repository whichever terminal the File Bar follows: the list of a
  group, a commit or a stash, a file's change bars, blame and Open Changes, the versions a diff
  compares, and what the tab changes, such as Stage or Apply Stash. It goes through a session that
  shows the repository: the Workspace's own where that does, else a terminal's, first of those the tab
  was opened through and the File Bar follows, then of those that stand at the repository's top,
  inside it or right above it. A file's repository is the innermost around it that these sessions
  tell of, so a worktree inside its own repository counts while a terminal stands in it. Once the
  session shows the repository no more, as after its terminal closed or went elsewhere, a list stays
  while another is looked for. With none, until a terminal shows the repository again, a list says that
  it is no longer open here, a file's tab has no Git, and the session that reads a diff's file reads
  its versions for that one file, as Git stores them. Where that file cannot be asked for, as with a
  folder now at its path, the diff says what a list does.
- A tab is its file's machine and key, so the same path opened on two machines shows in two tabs, and
  what a tab opens, such as a link in its text, its Markdown preview or a side of its diff, opens on
  its machine. Reveal in File Explorer is there only for this computer's files. A search reads the
  unsaved text only of tabs on the machine it searches, a move or delete reaches only tabs on the
  machine it changed, and two files compare only on one machine.
- A terminal link opens its file on the machine that runs the terminal, from where it stands; one
  that runs on another machine than the Workspace's opens it in that terminal's session. A leading
  `~` stands for that machine's home folder, which a session that cannot edit files does not
  report, so there it is no link. A folder ends the lookup without opening a tab. A folder notice
  or a link failure appears in the Workbench's notification cards, leaving the terminal available.
- While the pointer rests on a terminal file link, the Client states the places following it would
  try, in one request on that machine. A folder or a missing path then shows as no link; an answer
  the Server cannot give shows the link as before. Answers last a few seconds, so moving back and
  forth over a terminal's output asks again only for links not yet asked about, and a session
  opened only to ask closes half a minute after its last question.
- The Client asks for a grant only on an explicit gesture: opening, dropping, picking or typing a path,
  or following a terminal link, which grants the one file it opens wherever it lies
  ([why](../../orchbee-files/README.md#scope-and-grants)). An open Markdown text brings along the
  images it shows from its own folder, as VS Code's preview does. Asking whether a terminal link
  names a file, or offering a copy of its whole path, states its places and grants none; the
  [look into that file](workbench.md#links) takes the grant that following the link would, and only
  for as long as it reads. Grants are those of one session, so the one that reads a tab's file asks
  for it.
- Git's prompts show only in a window viewing the Workspace. A secret lives in the quick input's
  memory alone and is cleared as the prompt settles; leaving the Workspace closes the question
  unanswered.
- VS Code's question whether to open the repositories above the root, or around the files opened
  outside it, leaves out those the Workspace already shows: what a Source Control of the Workspace
  showed in the window's run, and what one of its terminals stands at the top of, right above or, for
  a file's repository, inside. Opening a file from a terminal in another repository so asks nothing,
  while a repository that nothing in the Workspace shows is asked about as VS Code asks.
- A commit keeps its session and that session's prompts until it ends, so its message tab outlasts a
  hidden overlay and a switch to another terminal or Workspace.

## Place in the window

- The File Bar docks on the side of the terminal area that the shown Workspace's layout gives it,
  the right for a Workspace without a layout of its own; `appearance.file_bar.position` names the side
  a new Workspace starts with, and open Workspaces keep theirs. Moving it to the other side, by its
  menu, its keys or a drag of its toggles row, changes only that Workspace's layout, for every window.
  Where the authority lays out no Workspaces, as the demo, the setting places it in every Workspace
  and a move writes the setting. The Sidebar never moves. Its width commits on release, while the
  terminals follow its divider as it moves, a resize per column, as they follow the Sidebar's. It
  docks where the terminal area keeps 481 px beside it, however many Areas divide those, or above or
  below an Area, where it takes no width; otherwise it steps aside as the Sidebar does, as it does
  while an Area is maximized, and opens over the layout from the side it stands on, and only a docked
  choice persists, so regained room docks it as it was left; open over the layout as the room comes
  back, it stays shown where it now fits, with the keys it held, and docked with the keys as the room
  goes, it opens over the layout with them. Docked, it narrows to 240 px before the Areas beside it go
  below what a divider leaves them.
- The toggles row ends in ⋯, the File Bar's Area menu, whose items also end the row's right-click
  menu: Move File Bar Left or Right, and Hide File Bar. A File Bar never floats.
- Whether the File Bar shows is each Workspace's own, so its button, keys and menus act on the
  Workspace the window shows; its width, view and hidden toggles are the device's. A Workspace without
  a state of its own shows it as it was last left anywhere, which is how a layout kept before
  Workspaces had their own leaves every Workspace, and a Workspace the window showed keeps what it
  showed when the File Bar changes in another. A switch shows the next Workspace's state in its first
  render, so the File Bar never shows in and out, and the terminal area keeps its size where the two
  agree.
- Docked, the File Bar is an Area of the Workspace's layout beside its Areas of Tabs, each of which
  has a Tab row of its own over only that Area, and it is drawn as one of them wherever the layout
  puts it, at either end of the window, between Areas, or above or below one: its toggles row lies
  on the window's ground, as tall as a Tab row and level with the Tab rows beside it, with its
  first toggle where the sheet starts, and what the active view shows stands on a sheet below the
  row, an Area's sheet in its inset, corners and shadow. Its sheet keeps from a neighboring Area's
  sheet, and from the window's sides and foot, what an Area's sheet keeps, and its divider is the
  one between two Areas. What stands in the views' place, while they load, cannot load, or the
  Workspace's machine was deleted, stands on the same sheet. Opened over the terminal area the File
  Bar starts below the Tab row, and there and filling the window its row and its view lie on the
  window's ground, which it brings with it, with no sheet inside it. The Sidebar keeps its own top
  row and resize edge from the window's top to its bottom.
- The view toggles sit in the toggles row as tabs, so none reads as a second File Bar button. The
  current view's is raised, as an Area's active Tab is, only while the keys are in the File Bar,
  and every row's active Tab lies flat meanwhile; otherwise it lies flat, as the active Tab of a
  row the keys do not act on does, outlined, with its icon in the other toggles' ink. The keys stay
  in the File Bar while a menu or a dialog opened from it shows and while the window is in the
  background, and leave it once something else in the window takes them or the File Bar goes out
  of sight. Every form of the File Bar follows this. At the window's top, docked or filling the
  window, the row is the column's part of the title bar and keeps the places of the buttons
  floating over it: at the window's start the Sidebar button's while the list hides, after a desktop
  window's own as far as they reach past the rail, and the File Bar button's at its end. Only where a
  desktop window's caption buttons stand at that end does the column keep a band above the row for
  those places and the caption buttons', and in the row below it the toggles are level with the title
  rows of the Panels beside it, as far above the sheet as everywhere else.
- The File Bar button is one element in every state rather than one per row, so it keeps focus as it
  toggles. It stays at the window's top end, before the caption buttons, and follows the layout and
  the File Bar over it in the document because Electron folds app regions in document order and its
  no-drag region must come after the drag region beneath it.
- In Desktop the empty space of the rows along the window's top, the Tab rows and the File Bar's top
  row, is the window's drag region, as the Sidebar's top row is; a Tab row lower in the layout is
  not. The toggles row is not one, so a drag from anywhere in it moves the File Bar to the other
  side; while the Workspace has several docked Areas of Tabs, it drags the File Bar as a whole Area
  instead, as [`workbench.md`](workbench.md#panel-workspace) says.

## File overlay

The overlay is a pop-up over the terminal area. Where the authority serves the Area commands it is
the Workspace's floating window, which shows what [`workbench.md`](workbench.md#panel-workspace)
says beside the overlay's own tabs; a Server without them keeps its file tabs alone. Both draw the
same frame (`src/floating-frame/`), which behaves as follows.

- It renders over the Workbench root, outside the panel group, so it never resizes the terminal area
  or a PTY. It stays below the `36px` row at every tier and has no scrim: the layout beside it stays
  as it is, and in use.
- A File Bar shown over the terminal area, in a narrow window or the mobile layout, covers the frame
  where they meet, open or shrunk, rather than the frame covering its list; closing the File Bar
  shows the frame again where it was.
- Picture-in-picture stays below the `36px` row, which drags the Desktop window: a move or a resize
  stops there and at the window's other edges, so it stands over the Sidebar and the File Bar as
  well. It keeps to the corner and the distances a move left it at, the terminal area's while it lies
  inside that area and the window's otherwise, so a room that no longer holds it there, as when the
  Sidebar or the File Bar widens or the window narrows, moves it back inside in the same frame and
  gives the place back once there is room again.
- It is non-modal: a `region` landmark, never a dialog, so focus routing does not treat it as an
  exclusive surface, and it joins the region cycle after the File Bar, except while a File Bar over
  the terminal area hides its picture-in-picture.
- A press beside it leaves it open. It gives way to picture-in-picture by itself only for what the
  person asks for that lies mostly under it, as [`workbench.md`](workbench.md#panel-workspace) says:
  a docked Panel that a press or the keys go to, a docked Tab pressed, a docked Area that a request
  names. The frame derives these from presses, focus and the Areas requests name, not from
  individual controls, so a new control needs no wiring. Another Tab or Workspace shown leaves it as
  it is.
- While it is open with the keys, no terminal beside it takes them by itself: focus that leaves for
  no element, as when the window loses focus or a press lands on an empty part of the Sidebar, stays
  nowhere, and the keys given back, as by Escape in a view or a close that leaves the same terminal
  showing, go to the overlay. A press or the keys going into a docked Area take them there with the
  overlay still open, which has them again once the person goes back into it.
- Escape is no shortcut binding: the overlay hears it as it bubbles, after the focused widget, field
  or drag, so it never takes an Escape that one of them needs.
- Picture-in-picture shows the same mounted editor, so shrinking and restoring load nothing. The
  floating window shows a picture of it at the size it keeps, as
  [`workbench.md`](workbench.md#panel-workspace) says, so nothing lays out again either; the frame
  of a Server without the Area commands lays it out again at the same font size, without its
  breadcrumbs and its info row. A later run restores an overlay that way even if it was open, because
  the terminal takes the keys as a Workspace first shows.

## Files in Panels

Where the authority serves the Area commands (`serverServesAreaCommands`), a file is a content of a
Panel that the Session keeps, and the overlay keeps only the views no content can name:

- A content's `editor` text is `{"v":1,"input":…}` with the tab's restorable input and its keys in
  order (`model/file-content-editor.ts`), at most 8 KiB, so one view on one machine always writes one
  text and the Session opens it once. The editor a file shows in, where it scrolled and which Panel
  shows it stay this window's.
- A view a later run cannot show again (a new file's text, Git's output, a commit's message, a diff
  with a side only this run holds, such as a save conflict, Compare with Saved, the replace preview
  or Compare Changes) or whose text is longer stays this window's own and opens in the Workspace's
  floating window, as a Tab among those of its Area. The window shows either one of them or a Tab of
  the Area, asks the save question as it closes, and closing a commit's message answers Git. A new
  file that a docked row's New Tab menu starts stands in that row instead, which holds it as
  [`workbench.md`](workbench.md#panel-workspace) describes. Of
  these views, those a later run can show again, as a search too long for a content to name, come
  back after a restart from this device's record of the overlay's own views
  (`orchbee:file-overlay:own-views:v1`), under the bounds of the overlay's record and shrunk to
  picture in picture, as the overlay came back before Panels; the rest do not. Each tab a content
  shows carries `panel`, and each that a docked row holds carries `area`, the Area of that row: both
  stay after the row's tabs, out of the row and out of that record (`projectFileOverlayRow`), and only
  a close that names one takes it; the row's tab acts while the keys are in the frame, a Panel's
  while they are in its view, and a docked row's while it is in front there. Once a new file is
  saved, the saved file becomes a content where its Tab stood, keeping the tab and its editor, or
  shows the content of that file already open.
- Each Workspace's overlay tabs follow its file contents (`tabs-synced`); a content this Client cannot
  read shows its title. The active tab follows the file the focused Panel shows, and only its view
  takes the keys the Workbench asks for, also when it shows only after the ask, unless the keys act
  on another Area of Tabs by then, as after a move out of its Area, while the overlay's row leaves
  such an ask, and publishes its editor to the overlay's commands.
- Each Panel that shows a file gets the view of its tab, drawn through a portal by the overlay's
  chunk, which loads and draws the views whether or not the overlay shows and keeps the documents of
  every tab a Panel shows held as the active tab's. Each view's content registers its Actions in the
  view's own scope under the Workbench's, apart from every other view's and the frame's, which share
  their ids, and the overlay's own shortcuts, the File Bar's included, run them there as the frame's
  run its own; Search prefers the copy of the file the keys go to, as it prefers a terminal's. Under
  its content, each view shows the frame's info row of its own editor, whether or not its tab is the
  active one, so the row's items, their keys and Search run Go to Line, Change Language Mode and the
  row's other Actions on that editor, docked or floating. A narrow Panel's row keeps only the cursor's
  position and the language, and picture in picture shows none, as a file rendered as a page, a
  document or a video does, of which the row has nothing to say.
- A file's view draws its title actions in its Panel's title bar, before the Panel menu, alone in
  its Tab or beside other Panels, docked or floating. They are what the content adds, such as Open
  Preview or the change navigation, the tab's buttons, such as Accept Local Changes, and the
  content's own menu while it holds a row, which a saved file's does not. That menu's rows start the
  Panel menu, so a title bar shows one ⋯; the floating window's row, where the title actions of its
  own views stand, has no ⋯ of its own and draws More Actions for them. The row's groups,
  such as Close All and Show Opened Editors, act on the
  row's tabs and stay in the frame. A press on them leaves the keys in the view, and a press or
  focus in a view makes its Panel the focused one, as one on a terminal does. An open a view's
  content asks for, as Open Changes or a Markdown link, reads its files where its tab does and opens
  where files open. Open Preview to the Side opens the preview in a new Panel right of the source's
  instead, in the same Tab, so that both show, and leaves a maximized source for both. One of that
  file in the Tab already takes the keys where it stands, and one in another Tab moves beside the
  source. Where the Session splits no Panel for a file, or refuses that one, the preview opens where
  files open. A Tab whose focused Panel shows a file draws the
  file's icon in its Tab row where it would draw the terminal; an Agent's icon and state stay where
  a terminal of the Tab runs one. A Tab where any Panel shows a file with unsaved text, this
  window's or another's, docked or floating, draws a dot where its close button stands, which gives
  way to the close glyph under the pointer, as VS Code's editor tab does, and keeps that button
  where it fits beside the Tab's icon; a pinned Tab, or one too narrow for it, draws the dot on its
  icon's corner.
- A Panel's view shows its file as it is whatever the overlay does: shrunk, the floating window
  shows a picture of its views and makes none of them compact, and the overlay's undo, find and
  lists keep to its own views.
- The keyboard given back to the terminal area, as Escape in the File Bar or the overlay or a closed
  menu gives it, goes to the view of the file the focused Panel shows, as VS Code gives it back to
  the active editor, and so does the region cycle's stop at an Area of Tabs. The floating window's
  stop gives the keys to what it shows, a Tab of its Area or the own view in front, and restoring it
  from picture in picture does the same. Where the Panel that held the keys
  closes, the Panel that takes the focus takes them, a file's view included, as a terminal takes
  them by itself; a view in a floating window takes them so only while its window holds the keys,
  as its terminals do.
- An editor's keys, its tab's commands and the two lists of open files, Open Editors and Quick
  Open's, reach a file wherever it stands. Next, previous and by position go along the row in front,
  whatever its Tabs show; Pin, the moves and Maximize act on the Tab that shows the file and on its
  Area, and a close on the file's content. Both lists follow the rows: the docked Areas, the floating
  window's Area, then the own views. Reopen Closed Editor brings back the files the last close took,
  with whatever they closed, each where it stood in its Area's row, after the Tabs pinned there, or
  in the floating window that closed with it; where its docked Area is gone, where files open.
- A close from this window that removes file contents, of a content, a Panel or Tabs, first closes
  their tabs with unsaved text, which asks to save or give it up as the overlay's close does; Cancel,
  or a save that fails, closes nothing. A tab whose content another Client closed keeps its unsaved
  text, out of sight, until a Workspace's close or opening that file again brings it back.
- The window's view reports the file contents whose text it holds unsaved (`unsavedContents`, at
  most 256), and the Session refuses any Client's close that would remove one meanwhile. A close
  from this window, after the save question, leaves the contents it removes out of its view until
  the close is answered, and sends once the Session acknowledged that, at most two Synchronize
  deadlines later, so this window's own text never refuses it; one the Session refuses for another window's unsaved text says so (`content-unsaved`).
- A file content another window holds unsaved shows read-only here, under one line that says it is
  edited in another window, unless this window holds it unsaved too. The Session pushes no view
  changes, so the window lists the other Clients' views when it comes to the front and when the file
  contents of its shown Workspace change.
- A file content follows its tab where this window moves the tab to another file or lets go of it,
  as the overlay's tabs do, in whichever Panel or floating window of the Workspace shows it
  (`observePanelTabs`): a rename or move of the file or a folder holding it, and a Save As that
  shows the new file in the tab's place, change the content's `editor` text, title and path
  (`content.file.update`), keeping the tab and its editor; a deletion, a Save As whose file is open
  as a content already, which then shows, and a move onto an open file close it. Until the Session
  publishes such a change, this window's tabs and Panels read the content as it will be, and one the
  Session refuses goes back to what the Session holds, saying so unless the content is gone. A
  content another Client moved to another file moves this window's tab of it there the same way,
  with its unsaved text, which stays in sight and listed unsaved, as VS Code moves a dirty working
  copy on a rename; only a content that really closed leaves unsaved text out of sight.
- The File Bar opens a file where it is open already, showing its Tab and its Panel, for which
  another one maximized there gives way; else as a new Tab right after the Tab this window shows in
  the Area of Tabs of the Workspace that last showed a file in this window, docked or floating, as
  VS Code opens an editor beside the active one, or, before one did in this run, in a docked Area
  that shows or holds one; else in the floating window, which then shows large. The Area that shows
  the file becomes the one the keys act on, and the file's view takes the keys.
- A file opened for a look, as a click in the Explorer opens it, shows in preview, in italics, as in
  VS Code: the next such file takes its place in the same Tab while that Tab stands in the Area
  where files open. The Workspace has at most one preview in this window. An edit, a double click on
  the Tab, Keep Open in its menu, and anything that moves, splits, pins or names the Tab keep the
  file, and so does turning Enable Preview Editors off.
- The overlay a Workspace kept on this device (`orchbee:file-overlay:tabs:v1`) moves the first time
  a window lays that Workspace out in Areas (`useWorkbenchFileOverlayMigration`): its tabs, in row
  order, become Tabs of the Workspace's floating window, which shows the one that was active and
  opens as picture in picture, as the overlay did after a restart. A view no Panel can show, as a
  search longer than a content holds, first joins the Workspace's own views in their record and
  comes back with them, also when the overlay already showed before the move
  (`keepFileOverlayOwnViews`). The record leaves first, so one window moves it; a file open in the
  Workspace already stays where it is, and an overlay whose first tab could not move goes back to
  the record for a later run. Sticky tabs, the preview tab and the width tier have no counterpart
  there, so they do not move.

## Unsaved work

- A tab holds unsaved text, and a multi-diff never does: editing a file in one opens the file's own
  tab. An unsaved tab leaves only through a decision about its text: saved, given up, or kept.
- Closing a Workspace, its Project or its worktree asks before it starts. A Workspace that goes for another reason keeps its tabs in memory behind a card
  that offers Save All and Discard, and its session stays until then; text that session can no longer
  save goes through the session of another Workspace of the same Session whose files are on the same
  machine.
- Quitting, and whatever else ends or replaces the Session the window shows, asks first, also about
  file operations still running. A reload instead leaves the edits with Desktop Main for the next
  document. Desktop's half is in
  [Unsaved edits](../../desktop/docs/window-lifecycle.md#unsaved-edits).
- Desktop delays no log-off or shutdown, so edits unsaved at the end of the operating-system session
  are lost.

## File operations and undo

- Tabs follow the files an operation moves and close for those it deletes or replaces.
- One undo stack per Workspace holds file operations and replaces across files, and an editor's Undo
  consults it before its own. Each step first checks the file's SHA-256, or an open tab's model
  version, so it never overwrites what something else wrote since. An undo holds the Workspace's
  session while it runs, since the session its change was made in may have closed.
- One Explorer clipboard per window serves every Workspace on the same machine. The mark it leaves on
  the system's clipboard tells a paste whether anything else was copied since.

## Browser storage

Each key is declared, validated and bounded in its module's `*-storage.ts`, under
[browser storage](../../../docs/frontend/browser-storage.md).

| Key                                                                  | Owner                      | Kept for                                                            |
| -------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------- |
| `orchbee:file-bar:{layout,explorer-sections}:v1`                     | `file-bar/`                | The device                                                          |
| `orchbee:file-bar:workspace-visibility:v1`                           | `file-bar/`                | Each Workspace, on any machine                                      |
| `orchbee:file-bar:ignored-watch-limits:v1`                           | `workbench/file-bar-host/` | Each Workspace                                                      |
| `orchbee:file-explorer:expanded-folders:v1`                          | `file-explorer/`           | Each Workspace, by absolute path, so a root that returns finds them |
| `orchbee:file-overlay:{tabs,tab-positions}:v1`                       | `file-overlay/`            | Each Workspace                                                      |
| `orchbee:file-overlay:pip-position:v2`                               | `floating-frame/`          | The device                                                          |
| `orchbee:file-overlay:pip-size:v1`                                   | `floating-frame/`          | The device                                                          |
| `orchbee:floating-frame:workspace-boxes:v1`                          | `floating-frame/`          | Each Workspace, on any machine, and the last one kept               |
| `orchbee:file-overlay:{diff-view,preview-tabs,breadcrumbs}:v1`       | `file-overlay/`            | The device                                                          |
| `orchbee:file-overlay:file-views:v1`                                 | `file-overlay/`            | The device, for each kind of file                                   |
| `orchbee:code-editor:find-history:v1`                                | `code-editor/`             | Each Workspace                                                      |
| `orchbee:code-editor:display:v1`                                     | `code-editor/`             | The device                                                          |
| `orchbee:file-search:{search-view,quick-open-history}:v1`            | `file-search/`             | Each Workspace                                                      |
| `orchbee:file-timeline:excluded-sources:v1`                          | `file-timeline/`           | The device                                                          |
| `orchbee:source-control:view-state:v1`                               | `source-control/`          | Each Workspace, except sections and selection mode                  |
| `orchbee:source-control:commit-inputs:v1`                            | `source-control/`          | Each repository of a Workspace                                      |
| `orchbee:source-control:{branch-publish,rebased-branch}-question:v1` | `source-control/`          | The device                                                          |
| `orchbee:source-control:{legacy,windows}-git-warning:v1`             | `source-control/`          | The device                                                          |
| `orchbee:git-graph:view:v1`                                          | `git-graph/`               | Each repository on its machine; the device, for the panes' sizes    |
| `orchbee:git-graph:columns:v1`                                       | `git-graph/`               | The device                                                          |
| `orchbee:git-graph:opened-repositories:v1`                           | `workbench/file-bar-host/` | Each Workspace on each machine                                      |
| `orchbee:file-saves:conflict-help:v1`                                | `workbench/file-bar-host/` | The device                                                          |
| `orchbee:file-saves:hidden-dot-files:v1`                             | `workbench/file-bar-host/` | Each Workspace                                                      |

They may live there because they hold only how the person arranged the window, the paths of files
they opened, and what they typed into search and commit boxes, never a file's text, a search's
results or a secret; losing one loses only that. A Workspace's entry names its Session, outside
which a Workspace ID is not unique, and the machine that holds its files, whose paths it records, so
a Workspace that changes machine finds what it kept on that one; whether the File Bar shows records
no path, and neither does where its floating window stands, so they name no machine and stay as the
Workspace moves. Its entries on every machine go with the Workspace. Tree selection and scroll, the
tabs' most-recent order, the reopen list and the selected tabs stay in memory, and a commit message
tab and Git Output are not restored.

Picture-in-picture's place reads `orchbee:file-overlay:pip-position:v2`, which says whether its
corner is the terminal area's or the window's. Without one it reads
`orchbee:file-overlay:pip-position:v1`, which every release up to 0.1.0-beta.36 wrote as a corner of
the terminal area, takes it as that, and writes nothing to it. No end is set for reading `v1`; ending
it is a decision of its own.

## Settings

The File Bar's keys are in the [user settings registry](../../../crates/local-runtime/README.md).
No other VS Code setting exists, and everything else stays at a fresh VS Code's default. Every key is
at user scope, so what VS Code would write for its workspace is written for the user. Neither the
Server nor `orchbee-files` reads one: autofetch, for example, is a timer of the Client's. What a VS
Code menu or question remembers as another setting, such as a view mode, a display toggle or Always
Pull, is in browser storage instead.

## Differences from VS Code

A menu item that a File Bar menu leaves out is named with its reason in that menu's parity test.
Beyond those:

- A Tab's Panels stand in for VS Code's editor groups, but only Open Preview to the Side opens a file
  beside another: the File Bar's Open to the Side opens a pinned tab and takes the keys, and a file
  dropped on the frame never splits it.
- Markdown, HTML and SVG files open in their preview rather than as text, because files are mostly
  read here. Preview | Code before More Actions switches such a tab in place, as `Ctrl+Shift+V` and
  the Actions behind it do, and the next file of that kind opens in the view last chosen. What else
  names an editor keeps to it and changes no choice: Open With…, a place in the text, such as a
  search result or a terminal link with a line, and a new file. VS Code shows no HTML file as a page.
  Open in Browser opens one [in Orchbee's browser](html-preview.md#the-file-as-a-page-of-the-browser).
  Where a row or a Panel's title bar has no room for the two words, one button names the other view,
  and where it has none for that either, both are rows of the ⋯ there.
- MP4, M4V, MOV, MKV and WebM videos and PDF files show in a preview, where VS Code has one for fewer
  kinds of video and none for PDF files.
- A PDF file, a video and a page stay as they are while another tab shows, for the six that showed
  last, and as they move between Panels and the floating window, since each would otherwise start
  over. A video that no Panel shows any more waits where it was.
- An image has buttons for its zoom, its actual size and its fit. The wheel zooms it, except on a Mac
  without Option, where it scrolls; a drag moves it, and a double-click goes between its actual size
  and its fit, where VS Code zooms on a click. The arrow keys and buttons go to the folder's previous
  and next image in the Explorer's order, in the same tab, and stop at the ends; each image keeps its
  own zoom.
- Format Document shows as a button in a JSON file's title, and the folding arrows beside the line
  numbers always show, where VS Code's show under the pointer.
- Escape in the Explorer ends at the open overlay, or at the terminal without one, after it closed
  find, cancelled a cut and cleared the selection.
- The Explorer reveals the active tab's file as another file becomes active, and not again as the
  Explorer or its Workspace comes back to show, which leaves the person where they were. VS Code
  reveals it each time the Explorer shows.
- A view that reads again what it shows says so only once that takes a second, where nobody asked for
  it.
- Files dropped on a terminal are typed in the format of the machine that holds them. Where a Panel
  shows its Agent's conversation in the terminal's place, they join the next message there, and so do
  those Insert Path into Terminal gives, which the menus call Add to Conversation then.
- A relative path in a terminal link starts where the terminal stands as the link is followed: where
  its shell last reported, or else its process's directory. VS Code starts where the shell stood for
  the link's line, or else where the terminal started. Without a shell's report the Workspace's root
  comes next, and a file found nowhere says it does not exist, where VS Code searches the workspace
  for the one file the path could name and otherwise opens Quick Open with it.
- A terminal path to a folder is no link, and following one the Server could not check opens nothing:
  VS Code reveals a folder of its workspace in the Explorer and opens any other in a new window,
  which in Orchbee would be another Workspace.
- A repository's whole history opens as a [graph](git-graph.md) in a tab of its own. Its button is on
  the repository's row in Source Control, after Refresh, where the Git Graph extension puts its own in
  VS Code; Action search, the title of Source Control's graph, the menus of a repository, a commit, a
  file and a folder, and the Workspace's menu open it too, and so does the New Tab menu of a row of
  Tabs, at whose end the graph then stands. Source Control's own graph keeps what VS Code's shows and
  how it lays it out, because it shows one branch beside the changes and fits a narrow column.
- Reveal in the file manager shows only for files on this computer, Download only for files on another.
- Worktree commands run Orchbee's worktree flows, and a worktree opens in a new Workspace where VS Code
  opens a window.
- Autofetch stays off until it is turned on in Settings › File Bar; VS Code asks whether to turn it
  on after the first operation on a remote.
- The card about files that are not all watched offers Reload, which watches again (`fs.rewatch`)
  where VS Code reloads the window, and names `fs.inotify.max_user_watches` where VS Code links
  instructions.
- Lines too long to send and a truncated Quick Open list are said on notices VS Code does not have.
- Where Search offers its `Files` filter, Go to File opens Search there, which before any text lists
  the files shown in this run rather than Quick Open's kept history, and offers neither Quick Open's
  `%` and `?` sessions nor its addresses; a `:` typed first goes to Go to Line, which keeps its own
  key.
- Quick Search (`%`) shows no preview of a match as the keys pass it, because the picker covers the
  overlay, and Open in Search View searches again where VS Code hands its results over.
- New Search Editor, its to-the-side form and the Search view's Open New Search Editor take the view's
  search text, files and toggles and search at once. The text selected in the overlay's editor stands
  in for the search text while that editor has the keys, or while the view's is empty; VS Code's
  button takes only the files and toggles, and its commands nothing of the view.
- A root move puts Quick Open's history away only between directories neither of which contains the
  other, for at most 20 of them; VS Code does so on every change of folder.
- An address typed in Quick Open that is no file's opens under the rules of a terminal's links, so one
  of any other scheme says that it did not open.
- Search and Quick Open apply the `.gitignore` files between the root and the top of the working tree
  ([why](../../orchbee-files/README.md#search)).
- UNC paths open nothing, since no session serves them, and Save As has no file types.
- A row's hover shows after VS Code's `workbench.hover.delay`, `500ms` or `1500ms` on macOS, longer
  than a control's tooltip because the pointer crosses rows on its way elsewhere.
- Source Control shows how many lines each change adds and removes, which VS Code does not.
- Source Control's toggle counts its pending changes in muted text after its icon, where VS Code
  draws a badge, since nothing there needs attention, and writes more than 99 as `99+`.

The editor's differences are under
[What Monaco keeps from the editor](code-editor.md#what-monaco-keeps-from-the-editor), and the keys'
under [Keyboard scopes](keyboard-shortcuts.md#keyboard-scopes).

## Out of scope

- Language services: completion, definitions, references, symbol rename, outline, `@` and `#` search,
  problems and formatters other than JSON's; also language detection from content and word-based
  completion.
- Debugging, tasks, extensions, the marketplace, and the command palette with the commands reachable
  only from it. Action search lists Orchbee's Actions and the focused editor's.
- Editor groups with tabs of their own, an editor area, and a tab bar shared by terminals and files.
- AI items, the three-way merge editor, Share, Learn More, Open in Images Preview, Open in Integrated
  Browser, vscode.dev links, Open in External Terminal, Retry as Admin, and Show Local in Save As.
- Forwarding the local ssh-agent to a remote machine, a Files group in the unified search, Review
  Changes on Agent rows, and dragging files from the File Bar into other applications.
- Hot exit.

## Adding to the File Bar

- **A view:** add its ID to `FILE_BAR_VIEW_IDS` in `file-bar/file-bar-layout.ts`; the type checker
  names the switcher, the column and the menu that then need it. Import it from the column so that it
  loads with the column's chunk, and add its show and focus Actions in
  `registerWorkbenchFileBarActions.ts`.
- **A tab kind:** add its input to `file-overlay/file-tab-inputs.ts` and follow the type checker. A
  kind that returns in the next run also needs its shape in `model/file-tab-input-schemas.ts`, which
  the stored tabs and a file content's `editor` text share: a kind that the strict schema lacks is
  neither saved nor opened in a Panel.
- **A file type with a preview:** add it to `filePreviewOf` in `file-overlay/file-previews.ts`, and to
  `FILE_VIEW_KINDS` where a person may also read it as text, which gives it the switch and its memory.
- **An Action and its key:** declare the ID with its module's others and register the handler in the
  module's Action scope. The key is a row of `WORKBENCH_SCOPED_SHORTCUTS` with its scope, its
  platforms' defaults and its own `name`; choose the TUI's with it, under the
  [keyboard transfer rules](../../../docs/INTERFACE-DESIGN.md#keyboard-transfer-rules).
- **A menu item:** add it to the menu's builder in VS Code's group and order, and to its parity test.
- **Copy:** take VS Code's English at the pinned commit with Orchbee's nouns, write zh-CN by
  [product language](../../../packages/i18n/docs/product-language.md#file-bar-copy), and put both in
  the domain of the view that shows it.

## Terminal interface

The TUI has no File Bar, file overlay or views yet; a terminal's shell tools and `$EDITOR` are what it
offers. `apps/orchbee/crates/workbench-client` owns the counterpart, which is complete once the TUI
offers the same Actions, root and `orchbee-files` session. Prefix `e` is reserved for it.
