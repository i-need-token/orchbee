# Keyboard shortcuts

`@orchbee/web` owns client-local overrides for a focused catalog of frequent semantic shortcuts.
Workbench and projected-terminal features continue to own their Action inputs and platform
defaults. The Web composition combines those declarations, validates one complete effective table,
and injects that same source into the mounted Workbench and projected terminals. Menus, tooltips,
the Action search surface, and shortcut settings project labels from that effective table; none of
those surfaces owns another binding copy.

## Initial catalog

| Shortcut ID                                      | Scope                             | Apple default            | Standard default       |
| ------------------------------------------------ | --------------------------------- | ------------------------ | ---------------------- |
| `workbench.search.actions.open`                  | Workbench                         | `Cmd+Shift+P`            | `Ctrl+Shift+P`         |
| `workbench.focus.next-region`                    | Workbench                         | `Cmd+F6`                 | `Ctrl+F6`              |
| `workbench.focus.previous-region`                | Workbench                         | `Cmd+Shift+F6`           | `Ctrl+Shift+F6`        |
| `workbench.terminal.create`                      | Workbench                         | `Cmd+T`                  | `Ctrl+Shift+T`         |
| `workbench.terminal.create-current-directory`    | Active terminal                   | `Option+Cmd+Enter`       | `Ctrl+Alt+Enter`       |
| `workbench.terminal.font-size.increase`          | Workbench                         | `Cmd+=`                  | `Ctrl+=`               |
| `workbench.terminal.font-size.decrease`          | Workbench                         | `Cmd+-`                  | `Ctrl+-`               |
| `workbench.terminal.font-size.reset`             | Workbench                         | `Cmd+0`                  | `Ctrl+0`               |
| `workbench.tab.select.1` … `.9`                  | Workbench                         | `Cmd+1` … `Cmd+9`        | `Ctrl+1` … `Ctrl+9`    |
| `workbench.tab.select-previous`                  | Workbench                         | `Cmd+Shift+[`            | `Ctrl+PageUp`          |
| `workbench.tab.select-next`                      | Workbench                         | `Cmd+Shift+]`            | `Ctrl+PageDown`        |
| `workbench.tab.active.move-backward`             | Workbench                         | `Ctrl+Shift+,`           | `Ctrl+Shift+,`         |
| `workbench.tab.active.move-forward`              | Workbench                         | `Ctrl+Shift+.`           | `Ctrl+Shift+.`         |
| `workbench.tab.title.set`                        | Workbench                         | `Cmd+Shift+I`            | `Ctrl+Alt+Shift+T`     |
| `workbench.agent.start`                          | Workbench                         | `Cmd+Shift+G`            | `Ctrl+Shift+G`         |
| `workbench.terminal.active.close`                | Active terminal                   | `Cmd+W`                  | `Ctrl+Shift+W`         |
| `workbench.panel.active.focus-down`              | Active panel                      | `Cmd+Option+Down`        | `Ctrl+Alt+Down`        |
| `workbench.panel.active.focus-left`              | Active panel                      | `Cmd+Option+Left`        | `Ctrl+Alt+Left`        |
| `workbench.panel.active.focus-next`              | Active panel                      | `Ctrl+Shift+]`           | `Ctrl+Shift+]`         |
| `workbench.panel.active.focus-previous`          | Active panel                      | `Ctrl+Shift+[`           | `Ctrl+Shift+[`         |
| `workbench.panel.focus-last`                     | Workbench                         | `Ctrl+Shift+;`           | `Ctrl+Shift+;`         |
| `workbench.panel.child-terminal.select-next`     | Active panel                      | `Cmd+Option+]`           | `Ctrl+Alt+PageDown`    |
| `workbench.panel.child-terminal.select-previous` | Active panel                      | `Cmd+Option+[`           | `Ctrl+Alt+PageUp`      |
| `workbench.panel.child-terminal.toggle`          | Active panel                      | `` Ctrl+` ``             | `` Ctrl+` ``           |
| `workbench.panel.content.move`                   | Active panel                      | `Cmd+Shift+M`            | `Ctrl+Shift+M`         |
| `workbench.panel.active.focus-right`             | Active panel                      | `Cmd+Option+Right`       | `Ctrl+Alt+Right`       |
| `workbench.panel.active.focus-up`                | Active panel                      | `Cmd+Option+Up`          | `Ctrl+Alt+Up`          |
| `workbench.panel.active.move-down`               | Active panel                      | `Cmd+Option+Shift+Down`  | `Ctrl+Alt+Shift+Down`  |
| `workbench.panel.active.move-left`               | Active panel                      | `Cmd+Option+Shift+Left`  | `Ctrl+Alt+Shift+Left`  |
| `workbench.panel.active.move-right`              | Active panel                      | `Cmd+Option+Shift+Right` | `Ctrl+Alt+Shift+Right` |
| `workbench.panel.active.move-up`                 | Active panel                      | `Cmd+Option+Shift+Up`    | `Ctrl+Alt+Shift+Up`    |
| `workbench.panel.active.equalize`                | Active panel                      | `Ctrl+Cmd+=`             | `Ctrl+Alt+=`           |
| `workbench.panel.active.maximization.toggle`     | Active panel                      | `Cmd+Shift+Enter`        | `Ctrl+Shift+Enter`     |
| `workbench.panel.active.agent-view.toggle`       | Active terminal running an Agent  | `Cmd+Shift+X`            | `Ctrl+Shift+X`         |
| `workbench.panel.active.resize-left`             | Active panel                      | `Ctrl+Cmd+Left`          | `Alt+Shift+Left`       |
| `workbench.panel.active.resize-right`            | Active panel                      | `Ctrl+Cmd+Right`         | `Alt+Shift+Right`      |
| `workbench.panel.active.resize-up`               | Active panel                      | `Ctrl+Cmd+Up`            | `Alt+Shift+Up`         |
| `workbench.panel.active.resize-down`             | Active panel                      | `Ctrl+Cmd+Down`          | `Alt+Shift+Down`       |
| `workbench.panel.active.split-right`             | Active panel                      | `Cmd+D`                  | `Ctrl+Shift+D`         |
| `workbench.panel.active.split-below`             | Active panel                      | `Cmd+Shift+D`            | `Ctrl+Shift+E`         |
| `workbench.search.all.open`                      | Workbench                         | `Cmd+Shift+K`            | `Ctrl+Shift+K`         |
| `workbench.settings.open`                        | Workbench                         | `Cmd+,`                  | `Ctrl+,`               |
| `workbench.shortcuts.open`                       | Workbench                         | `Cmd+/`                  | `Ctrl+Shift+/`         |
| `workbench.workspace.create`                     | Workbench                         | `Cmd+Shift+N`            | `Ctrl+Shift+N`         |
| `workbench.sidebar.toggle`                       | Workbench                         | `Cmd+B`                  | `Ctrl+Shift+B`         |
| `terminal.search.open`                           | Focused terminal or Find          | `Cmd+F`                  | `Ctrl+Shift+F`         |
| `terminal.hints.open`                            | Focused terminal                  | `Cmd+Shift+O`            | `Ctrl+Shift+O`         |
| `terminal.selection.copy`                        | Focused terminal with a selection | `Cmd+C`                  | `Ctrl+Shift+C`         |
| `terminal.clipboard.paste`                       | Focused terminal                  | `Cmd+V`                  | `Ctrl+Shift+V`         |
| `terminal.history.prompt-previous`               | Focused terminal                  | `Cmd+Up`                 | `Ctrl+Up`              |
| `terminal.history.prompt-next`                   | Focused terminal                  | `Cmd+Down`               | `Ctrl+Down`            |
| `terminal.history.scroll-line-up`                | Focused terminal                  | `Ctrl+Shift+Up`          | `Ctrl+Shift+Up`        |
| `terminal.history.scroll-line-down`              | Focused terminal                  | `Ctrl+Shift+Down`        | `Ctrl+Shift+Down`      |
| `terminal.history.scroll-page-up`                | Focused terminal                  | `Ctrl+Shift+PageUp`      | `Ctrl+Shift+PageUp`    |
| `terminal.history.scroll-page-down`              | Focused terminal                  | `Ctrl+Shift+PageDown`    | `Ctrl+Shift+PageDown`  |
| `terminal.history.scroll-top`                    | Focused terminal                  | `Ctrl+Shift+Home`        | `Ctrl+Shift+Home`      |
| `terminal.history.scroll-bottom`                 | Focused terminal                  | `Ctrl+Shift+End`         | `Ctrl+Shift+End`       |
| `terminal.selection.select-all`                  | Focused terminal                  | `Cmd+A`                  | `Ctrl+Shift+A`         |
| `terminal.clear`                                 | Focused terminal                  | `Cmd+K`                  | `Ctrl+Shift+L`         |

The application registers separate defaults for new Tab, active-terminal close, Panel maximization, splits, paste and Tab navigation. Apple All search uses `Cmd+Shift+K`, Standard's key with Command,
leaving the familiar `Cmd+K` to clear only the focused terminal and `Cmd+Shift+F` to Find in Files
where the File Bar is offered. Standard Clear uses `Ctrl+Shift+L`;
Standard defaults deliberately leave unshifted `Ctrl+B/T/W/K/F/D/E/V/A/L` and `Ctrl+C` available
to the shell, terminal applications, and multiplexers. A user may deliberately record another
supported custom chord. Product conflicts remain prohibited even when an Action is temporarily
unavailable.

On Windows, as in Windows Terminal, `Ctrl+C` in the focused terminal also invokes
`terminal.selection.copy` while that terminal has a selection, then clears the selection once the copy
completes; a failed copy keeps it. Without a selection Copy is unavailable, so the key reaches the
program and interrupts it. This is a fixed platform convention, not a catalog binding: the
composition reports Windows from `navigator.platform`, it is checked before the catalog bindings, it
never applies in the Find surface, and macOS and Linux keep only their catalog copy chord. The TUI
applies the same rule on Windows.

New Workspace and the shortcut reference carry the TUI's `Ctrl+B Shift+N` and `Ctrl+B ?` with the platform modifier: `Cmd+Shift+N` and `Ctrl+Shift+N` create [another Workspace in the same folder](project-workspace.md#starting-work) at once, where the focused Panel stands or in [the listed Project](project-workspace.md#the-listed-project), and `Ctrl+Shift+/` opens Settings on the shortcut reference. Apple takes `Cmd+/` because `Cmd+?` opens the system's Help search. The sidebar toggle stays `Cmd+B` on Apple but `Ctrl+Shift+B` on Standard, where `Ctrl+B` is the TUI's prefix and readline's backward-char. A browser that keeps `Ctrl+Shift+N` for its own private window never delivers it to the page; Desktop receives it, and the row and Search still create a Workspace.

Prompt navigation uses `Mod+Up` and `Mod+Down`, as VS Code's terminal does. Line, page, top and bottom history navigation uses `Ctrl+Shift+Arrow/Page/Home/End`, with one row of page overlap. Each Action has one customizable effective binding. The terminal package owns [Prompt navigation](../../../packages/terminal/docs/prompt-navigation.md) and [Keyboard scrollback](../../../packages/terminal/docs/keyboard-scrollback.md).

Application font increase, decrease and reset use `Mod+=`, `Mod+-` and `Mod+0`; Mod is Command on Apple and Control on Standard. The window's own zoom, which the Desktop's application menu or the browser runs, has keys beside them that Workbench binds nothing to and a focused terminal leaves alone: Standard `Ctrl+Plus` and Control with the number pad's plus, minus and zero, and Apple `Cmd+Plus`, `Cmd+Shift+-` and `Cmd+Shift+0`. Quick Select, the visible keyboard hints, uses `Mod+Shift+O`, leaving Standard `Ctrl+Shift+E` for Split Below. [Keyboard hints](../../../packages/terminal/docs/keyboard-hints.md) owns targets, effects and cancellation.

Start Agent uses `Cmd+Shift+G` on Apple and `Ctrl+Shift+G` on Standard, G for Agent. It opens the dialog only while the Session can start an Agent.

Find in terminal uses Apple `Cmd+F` and Standard `Ctrl+Shift+F`, the counterpart of the TUI's `Ctrl+B F`. The keys inside the Find surface are fixed, not catalog entries, and read the same in both clients: Enter and Down go to the next match, Shift+Enter and Up to the previous one, Escape closes, and `Alt+C` toggles Match case. `Alt+W` and `Alt+R` toggle Match whole word and Use regular expression, which the TUI does not have. Apple uses `Option+Cmd+C`, `Option+Cmd+W` and `Option+Cmd+R` for the toggles because Option with a letter types a character there.

Last Panel uses `Ctrl+Shift+;` on both platforms, the TUI's `Ctrl+B ;` with the Panel-focus family's `Ctrl+Shift`. It returns to the most recent other Panel this window focused that still exists, in any Tab or Workspace, and falls through when there is none. Active-Tab movement uses `Ctrl+Shift+,` and `Ctrl+Shift+.`. Cyclic Panel focus uses `Ctrl+Shift+]` and `Ctrl+Shift+[` in canonical depth-first leaf order within the current Tab, wrapping with at least two Panels. Positional focus uses `Ctrl+Shift+1` through `Ctrl+Shift+0`, where `0` means ten; missing positions never clamp. Apple `Command+digit` remains Tab selection.

Select next child terminal and Select previous child terminal use Apple `Cmd+Option+]` and `Cmd+Option+[` and Standard `Ctrl+Alt+PageDown` and `Ctrl+Alt+PageUp`: Tab selection's keys with the Panel-focus family's Alt, which replaces Shift on Apple. They are the TUI's `Ctrl+B )` and `Ctrl+B (`. Each press shows the focused Panel's next or previous terminal, the main terminal, with the child terminal drawer collapsed, and then each child terminal in the bottom bar's order, wrapping at both ends, and gives that terminal the keyboard. Without a child terminal both are unavailable and the chord falls through. While a code editor has focus, the Apple chords fold and unfold there. Toggle child terminal uses `` Ctrl+` `` on both platforms, VS Code's key for its terminal: it collapses the drawer, or opens it on the child terminal this window showed in the focused Panel last, else on the first, and falls through as the other two do. The TUI has no such key; its `Ctrl+B )` and `Ctrl+B (` reach the main terminal too.

Move Content To… opens the focused Panel's Move to menu for the content it shows, and is unavailable without a shown content or where the Session serves no Area commands. With the keys in an Area's Tab row, the same chord opens that row's Move to menu for the whole Tab the keys stand on, else for the Tab the Area shows. Its rows have no keys of their own, since the arrow keys choose among them. Outside Apple, a file's text editor keeps `Ctrl+Shift+M` for the editor's own binding, so there Action search opens the list, and the Tab's right-click menu moves the whole Tab.

Visible Panel focus and swap use `Ctrl+Shift+F7` and `Ctrl+Shift+F8`. Two Panels select the other Panel immediately; larger layouts use a source-excluding alphanumeric selector. Workbench owns order, multi-character labels, stale cancellation and Action delegation. Rename Tab uses Apple `Shift+Cmd+I` and Standard `Ctrl+Shift+Alt+T`, sharing one semantic Action with the Tab menu's Rename row and Action search.

Move Panel Divider Left, Right, Up and Down use Standard `Alt+Shift+Arrow`, Windows Terminal's pane-resize chord, and Apple `Ctrl+Cmd+Arrow`, because `Option+Shift+Arrow` extends a text selection by word there. Each press moves the divider nearest the focused Panel on that axis one five-point step in the arrow's direction, whichever side of it the Panel is on, as the TUI's resize actions do; a held chord repeats. With no divider on that axis, or while a Panel is maximized, the chord falls through. While the focused Panel shows a child terminal, Up and Down move its child terminal drawer's top edge instead, one step of five percent of the Panel's terminal area, also with one Panel or a maximized one; at the drawer's limit a press settles, and Left and Right still move a divider.

Equalize Panels uses Apple `Control+Command+=` and Standard `Ctrl+Alt+=`. Same-axis nested Panels receive equal normalized extents; a perpendicular subtree counts as one parent-axis unit and is recursively equalized on its own axis.

## Terminal paste routing

The platform-default `terminal.clipboard.paste` chord has a native-event fallback because
`@orchbee/terminal` owns the MIME-aware DOM `paste` contract. On Desktop, files copied in a file
manager paste their paths into a terminal on this computer, as a drop of them does. Otherwise plain
text is authoritative when present, while an image-only event emits exactly one synthetic
press/release pair of the key the running Agent pastes an image on, without reading image bytes:
`agentImagePasteKey` chooses it for a terminal on this computer. A custom paste chord cannot cause
that browser event and therefore invokes the Paste Action.

A terminal on another machine has neither this computer's files nor its clipboard. Where the
Session's handshake lists `terminal-file-transfer`, copied files that are on disk, an image pasted
alone, and dropped files are sent to that machine, at most 64 MB in all for one paste, and the
paths of the copies there are typed, quoted for that machine's shell, once every file has arrived.
Typing and other pastes go on meanwhile; a transfer still running after a second shows in the
terminal's status, and one that fails says why there and types nothing. Without the capability,
copied files keep the clipboard's text or image, a drop types this computer's paths, and an image
alone sends `Control+V`, since the window does not know the machine's system.

The terminal's hidden textarea remains the sole browser-editing and IME owner while an ordinary
Host selection is active; Canvas and accessibility descriptions project that selection without
creating a document-global DOM Range. Native paste may arrive at the textarea or at a
package-owned terminal-presentation descendant, so the terminal root provides a bounded fallback
that runs the shared paste path exactly once. Application-owned descendants such as the Find input
retain their own native editing behavior and are never consumed by that fallback.

The projected-terminal clipboard Action coordinator owns whether one exact selection Copy or Paste
Action is pending. Shortcut resolution combines the normalized chord with that synchronous state:

| Effective paste chord | Selection Copy | Paste Action | Route                                                               |
| --------------------- | -------------- | ------------ | ------------------------------------------------------------------- |
| Platform default      | Idle           | Idle         | Preserve the key event default for one native `paste` event         |
| Platform default      | Pending        | Any          | Invoke Paste Action and wait for that exact Copy                    |
| Platform default      | Idle           | Pending      | Invoke Paste Action so its concurrency policy rejects the duplicate |
| Custom                | Any            | Any          | Invoke Paste Action                                                 |

An Action route consumes the key only while the Action is enabled; otherwise browser or terminal
behavior remains available. A selection Copy remains pending until its exact Promise settles. The
Paste Action snapshots and awaits that Promise before reading current clipboard text, rechecks
cancellation, and performs no retry. Copy failure retains its own result and Paste reads the current
clipboard after settlement. The Paste Action remains pending through preparation and terminal
publication so a second default chord cannot escape through the native path and duplicate input.
Context-menu Paste always uses the Action route.

Each admitted shortcut takes exactly one route. Native routing invokes no Action, reads no
clipboard text, produces no Action status, and delegates text/image precedence to the
terminal adapter. Action routing never reads image bytes or more than
bounded plain text.

Directional Panel focus uses Apple `Command+Option+Arrow` and Standard `Control+Alt+Arrow`. The binding
selection is the only application-level concern here; Workbench owns spatial neighbor resolution.

Directional Panel movement adds Shift to the existing focus chords and uses the current weighted-rectangle neighbor. It swaps leaves while preserving source focus and never wraps at an outer edge.

Commands without an effective binding do not render an empty shortcut affordance. Reset,
split-left, and split-above remain intentionally unbound in this catalog.
Adding nullable or user-created bindings for initially unbound commands is outside this model.

## Workbench dispatch scope

Web publishes whether Workbench is the active product surface. The mounted Workbench owns one
capture listener on its document and participates only while that semantic scope is active. Focus
inside a terminal, Tab strip, sidebar control, Workbench interaction surface, or the document body
does not change Workbench binding applicability. Opening the full-screen Settings surface makes the
still-mounted Workbench inactive; closing Settings activates it again. Unmounting Workbench removes
the listener.

| Workbench surface state      | Binding decision                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Active with one or more Tabs | Resolve Workbench bindings independently of the focused Workbench region                       |
| Active with no Tabs          | New Tab remains enabled; current-directory creation, close, and Panel commands are unavailable |
| Settings is open             | Skip every Workbench binding and preserve event defaults                                       |
| Workbench is unmounted       | No Workbench listener or binding participates                                                  |

A resolved binding still runs only when its Action is enabled. Successful New Tab execution makes
the new Tab active and projects its first Panel terminal as the sole `autoFocus` target; the
injected terminal surface claims real input when ready. Active-terminal and active-Panel commands
resolve from the active Tab's remembered focused Panel rather than the keyboard event target, so a
sidebar or document-body focus does not redirect them. An unavailable Action preserves state and
does not call `preventDefault()`.

### Keyboard scopes

Configured commands, Workbench bindings, and the File Bar family's bindings resolve in that one
listener, which runs in the document's capture phase. Configured commands moved there from the
window's capture phase so that one ordered walk decides every key; they now follow the sidebar
drag and a [pointer drag](pointer-drag.md), which take every key while they hold the pointer, and
an until-press notice's dismissal, as Workbench bindings already did.

Where the File Bar is offered, a region that owns keys registers a keyboard scope while it is
mounted: the File Bar column, the file overlay, a Panel's file, a code editor, a tree or list widget,
or an open picker. The
listener walks the scopes around focus from narrowest to widest, then configured commands, then the
window's bindings, and the first available match takes the key. A key that one of those scopes binds
means that or nothing there: while its Action is unavailable the key goes on to the focused element
and runs no configured command and no window shortcut, so `Ctrl+Shift+T` in an editor with nothing to
reopen opens no terminal. A focused terminal is inside no registered scope, so neither File Bar keys
nor `Mod+K` sequences reach it. Without the offer no scope registers and no scoped binding exists, so
the walk is the configured-command and Workbench dispatch it always was.

A web page's own keys, its zoom, find, reload, back, forward, address and close keys, come before the
walk while focus is in the page's bars or cards, its address and find fields among them: the listener
leaves such a key to the page, which takes it there as it does inside, so `Ctrl+=` in the address
field zooms the page instead of growing the font. `Mod+W`, and `Ctrl+F4` on Windows and Linux, close
the popup over the page, else the page.

No key closes the window. The application menu's Close registers none, so a `Mod+W` that nothing
takes, as in the Sidebar or a dialog, does nothing.

A key that both VS Code and Orchbee use means VS Code's command while focus is inside the File Bar or
the overlay and Orchbee's anywhere else; only Apple's `Cmd+Shift+F` is Find in Files everywhere. A
default joins the window's scope only where no terminal would miss it, so on Windows and Linux
`Ctrl+P` and `Ctrl+E` open Go to File inside the File Bar and the overlay alone, and a shell keeps its
previous history entry and end of line where VS Code's terminal gives them up.

A tree or list widget gets keys in three edits. Its component declares the scope once and registers
the element that holds focus, which a `VirtualTree` does itself when its view passes
`keyboardScope={{ widget: 'explorer' }}`:

```tsx
const EXPLORER_KEYBOARD_SCOPE: WorkbenchKeyboardScope = { kind: 'widget', widget: 'explorer' };

const treeReference = React.useRef<HTMLDivElement>(null);
useWorkbenchKeyboardScope(treeReference, EXPLORER_KEYBOARD_SCOPE);
```

Each key is then a row in `WORKBENCH_SCOPED_SHORTCUTS` with the scope `widget:explorer`, its Action ID
and its platform defaults; an unmodified or Shift-only default such as F2 is legal there. Pass the
widget's Action scope as `actionScope` when its Actions register below the Workbench's scope. Last,
the row's `name` is the message Settings calls it by; typecheck refuses a row without one. A code
editor registers `{ kind: 'code-editor', yields }`, where `yields` lists the chords the editor binds
itself. A widget that handles keys itself lists them in the same field, which no wider row takes from
it once its own rows have passed; a `VirtualTree` registers its list keys there (see [Virtual
tree](virtual-tree.md)). So does a part of a region, as the Search view of the File Bar, by registering
the region's kind with `yields`. A region's row marked `outsideEditors` applies only while no code
editor inside the region has focus.

A widget that pastes what the system clipboard holds sets `browserPastes` on its row, because only
the browser's `paste` event brings it. The press the browser pastes on, `Cmd+V` or `Ctrl+V`, then
goes on to the browser without reaching any other listener and runs no Action, once while it is held,
and the widget handles the event. A key a person chose instead runs the Action, as in
[terminal paste routing](#terminal-paste-routing).

A row's keys follow its scope's rule. The window, `shell`, keeps a modifier other than Shift,
because a focused terminal receives every key the window does not take. The File Bar, the overlay,
a code editor and a picker also take a function key alone or with Shift, and a widget takes any key.
None takes Tab, which moves focus, except the Control and Tab of VS Code's quick switch, with or
without Shift. A row without a default for a platform does not exist there, so a key that applies to the
whole window on one platform and only inside the File Bar on another is two rows. A picker
registers `{ kind: 'quick-input' }` while it is open and is the narrowest scope: inside a dialog or
a menu, which otherwise keeps every key, its rows still run and nothing wider does. A picker admits
no sequence, so `Mod+K` there is one chord. Search's dialog keeps every key too, but answers the
bindings that open it, as the person set them, by closing or changing its filter; see
[Unified search](unified-search.md#interaction).

A sequence's waiting text and a missed step's text replace the status notice for as long as they
last: five seconds of waiting, ten seconds for the miss. The confirmation offer waits for that line
as it waits for any other notice.

#### Keys in frames

An [HTML preview](html-preview.md) and a PDF file show in frames, whose key events the page never
hears. The page therefore tells Desktop Main which chords it keeps: the bindings of the overlay, the
File Bar and the window, and the configured commands, as the person set them. While a frame has the
keys, Main takes those before the frame does and hands them back, and the page dispatches each as a
press on the frame. The keys for what an editor or an image preview shows stay with the frame, which
has its own use for them, and so does every key that the page does not keep.

While a visible Panel selector is active, its workspace root owns DOM focus and publishes an
exclusive keyboard-capture marker. The document-level Workbench shortcut listener skips events
inside that marker, then the workspace consumes every physical label, Backspace, Escape,
composition, repeat, modifier-held, and invalid key event. This prevents recursive shortcut
dispatch and terminal input while leaving outside-pointer cancellation available to the intended
destination.

`Mod+1` through `Mod+9` invoke `workbench.tab.select-by-position` with the matching one-based
position. Position is resolved from the canonical `TabModel.tabs` order of the Area the keys act on:
the pinned prefix comes first, followed by the current grouped and ungrouped order. In the large
floating window the views this window alone holds follow, as its row shows them. Tabs inside a
collapsed group still occupy positions, and the delegated `tabs.tab.select` Action expands the
selected Tab's group through the ordinary selection transition. A missing position is unavailable
and leaves the event untouched. `Mod+9` means the ninth Tab, never the last Tab.

`Ctrl+Shift+1` through `Ctrl+Shift+9`, plus `Ctrl+Shift+0`, invoke
`workbench.panel.active.focus-by-position` with exact semantic positions one through ten. The
position is resolved from the active Tab's canonical depth-first Panel-leaf order. An existing
target delegates to the ordinary Panel focus Action; the already-focused target is an intentional
available `unchanged` result and still consumes the event. A missing position, maximized layout,
stale source, invalid order, or missing lower Action is unavailable and leaves the event untouched.

### Current-directory Tab creation model

- **Problem and input:** A person needs a new Tab rooted in the directory of the terminal they are
  actually viewing. An invocation carries either no target, which resolves the active Tab's focused
  Panel, or one exact Panel target.
- **Data and ownership:** Workbench captures the displayed primary or child Presentation identity
  and reads its latest trusted non-empty `currentCwd`. The Server creates the Tab through `authority.createTab`; the Host remains
  authoritative for observed CWD and process launch.
- **Transition and revalidation:** Execution revalidates terminal context, Tab, Panel, and
  Presentation before resolving the same terminal's newest CWD and creating one ordinary terminal
  Tab with an explicit launch directory. Missing CWD, a stale identity, or an unavailable Host
  capability makes the Action unavailable, creates nothing, and preserves the key event.
- **Invariants and exclusions:** Success yields distinct Tab, Panel, and Presentation identities,
  focuses the new terminal through the keyboard handover, and preserves the source session. Ordinary
  New Tab keeps its Workspace/default CWD. Environment, executable, foreground process, output,
  attachment, SSH state, and remote-shell directory discovery are never cloned.

### Adjacent Tab selection model

- **Problem and inputs:** A person needs to traverse the row of Tabs in front without knowing a
  Tab position. Trusted input is the latest canonical `TabModel` snapshot, the large floating
  window's own views, and the semantic `previous` or `next` direction; the Action accepts no dynamic
  input.
- **Data, model, and ownership:** Workbench resolves one adjacent Tab ID from the row in front
  (`resolveWorkbenchRowInFront`). `@orchbee/tab-strip` remains the sole selection-state owner of an
  Area's Tabs and the existing prepared `tabs.tab.select` Action their only writer; the file overlay
  owns which of its views shows.
- **Outputs and transitions:** Zero or one Tab, a missing active Tab, or a missing lower Action is
  unavailable and preserves the key event. With at least two Tabs, previous selects index `i - 1`
  and next selects `i + 1`; crossing either boundary wraps to the opposite end. Selection uses
  `replace`, so grouped, collapsed, pinned, focus, and navigation behavior stay with the ordinary
  Tab-selection transition.
- **Invariants and revalidation:** The target differs from the active Tab, belongs to the same
  active terminal context, and follows canonical order rather than MRU order. Availability and
  execution each resolve from a current snapshot; a removed target or replaced lower registration
  blocks without direct mutation.
- Reordering, cross-Workspace traversal, cross-window traversal, and MRU traversal are excluded.

### Active Tab movement model

- **Problem and inputs:** A person needs to reorder the active Tab without leaving terminal input.
  Trusted input is the latest canonical `TabModel` snapshot plus the semantic `backward` or
  `forward` intent; each Workbench Action accepts no dynamic input.
- **Data, model, and ownership:** Workbench resolves the active Tab ID and one lower
  `tabs.tab.move` direction. `@orchbee/tab-strip` remains the sole owner and writer of Tab order,
  pinned partitions, group membership, selection, and active identity.
- **Outputs and transitions:** Within the active Tab's pinned or unpinned partition, backward and
  forward delegate one relative move. Crossing that partition's first or last boundary delegates
  `last` or `first`, preserving circular movement without violating the pinned-prefix
  invariant. A missing active Tab, a partition with fewer than two Tabs, or a missing lower Action
  is unavailable and preserves the key event. The prepared lower Action owns the synchronous
  commit and result.
- **Invariants and revalidation:** The same active Tab remains active and selected, every Tab
  identity remains present exactly once, pinned Tabs remain a contiguous prefix, and all grouping
  side effects follow the existing `TabModel` movement transition. Availability and execution each
  resolve from a current snapshot, so stale identities or registrations never trigger a direct
  fallback mutation.
- **Decisions and reference scope:** An interior Tab delegates `previous` or `next`; the first or
  last Tab of a multi-Tab pin partition delegates `last` or `first`; every unavailable state yields
  no decision. Movement retains active-Tab direction, circular boundaries and the exact defaults above; numeric, first/last, remote-control and cross-window movement are excluded.

### Tab title model

- **Problem and inputs:** A person needs to give the active or pointer-invoked Tab a stable name
  without losing the terminal's newer dynamic title. Opening accepts either no input, which resolves
  the active Tab, or an explicit trusted terminal-context/Tab identity captured by the menu. Commit
  carries that same identity pair and a string or reset intent.
- **Data, model, and ownership:** Workbench owns the exact `terminalContextId`/`tabId` target and
  sends the name to the Server as `tab-renamed`; the Server holds the Tab's nullable custom title.
  Natural OSC title, current CWD, and the published fallback continue to update independently
  beneath it.
- **Outputs and transitions:** Opening pre-fills the effective displayed title and selects it. A
  trimmed non-empty submission sets the custom title, including when it equals the current natural
  title. A shared name has no way back to following the terminal, so an empty or whitespace-only
  submission asks for nothing. Save and cancel close the modal and restore prior terminal focus.
- **Invariants and revalidation:** Opening and commit independently resolve the exact context and Tab
  from the current snapshot. Switching active Tabs while the editor is open cannot redirect the
  write; removal of either identity blocks it. Dynamic metadata remains recorded while custom text
  is visible, and a rename never writes terminal-owned metadata.
- **Decisions:** Each platform has one default chord. A shared localized modal starts with the current title, blank submission changes nothing, and the Server retains the result. Window-title editing, remote control and multiple simultaneous bindings are excluded.

### Terminal font-size transition model

- **Problem and inputs:** A person needs to resize every terminal without opening Settings. Input
  is one semantic `increase`, `decrease`, or `reset` Action while the Workbench shortcut scope is
  active; no terminal focus or Panel identity is required.
- **Data, model, and ownership:** Web's `TerminalSettingsController` sends each step as one edit
  of `terminal.font_size`, and steps accumulate until the settings file answers. Increase and
  decrease use a two-point step, clamp to the existing inclusive `8`–`48` range, and reset
  restores only the product-default font size.
- **Outputs and transitions:** A changed value is one edit; the snapshot it publishes gives every
  mounted terminal one complete presentation configuration, and a refused edit keeps the file's
  value. A boundary or already-default request is `unchanged`.
- **Invariants and revalidation:** All mounted terminals observe one application-wide value;
  unrelated appearance settings never change. An admitted exact chord is consumed even for an
  unchanged boundary result, so it cannot become browser page zoom. Settings deactivates the
  Workbench shortcut scope and preserves its own editing keys.
- Per-Panel zoom, browser-page zoom, keypad aliases, shifted-plus aliases, and multiple simultaneous
  bindings are excluded.

## Active-target command model

The thirty-two `workbench.*.active.*` Actions are context commands. Their Action invocation may carry an
explicit panel target from a menu; otherwise the active Tab's focused panel is the target. The
target is resolved again when execution starts, so a stale or absent target is unavailable and
does not consume the keyboard event.

`workbench.terminal.active.close` closes the terminal it is invoked on, and resolves exactly one
lower-level close operation:

| Active target state                            | Prepared operation                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| A target panel shows its main terminal         | Close that panel and every terminal it holds                         |
| A target panel's drawer shows a child terminal | Close that child terminal alone, as its bottom bar item's close does |
| No valid active Tab or target panel exists     | Unavailable; preserve state and event defaults                       |

Closing a Tab's last panel also closes that Tab, as the Server does for `panel.close`, and a Tab
whose earlier close ended without removing it closes the same way. The context
Action executes the already-registered panel close or child terminal close Action as a prepared
invocation. Those owners retain availability, running-process confirmation, cancellation,
serialization, and the authoritative commit; a child terminal therefore asks first only when it
runs something, and where the Session closes no child terminal alone the key closes nothing rather
than the Panel. The context Action reports the lower execution's
result and never mutates panel or Tab state directly. Confirmation cancellation leaves topology and
terminal sessions unchanged. Cancelling the context execution cancels its prepared lower execution;
if the lower operation has already committed, its completed result remains authoritative. A
missing or stale lower registration blocks the context Action without a direct fallback mutation.

Maximization resolves only when the active Tab has at least two panels. Right and below split
Actions resolve whenever a valid target panel exists. Each command prepares and executes the
existing panel Action, so menus, keyboard dispatch, and the Action search surface share the same
transition and availability result. An unavailable command is neither executed nor passed to
`preventDefault()`.

The four directional focus Actions resolve from the weighted split layout only while no Panel is
maximized. Workbench requires a neighboring Panel in the requested direction with positive overlap
on the perpendicular axis, never wraps at an outer edge, and delegates the result through the
existing Panel focus Action. A missing directional neighbor leaves the shortcut event available to
the terminal or browser.

The previous and next focus Actions flatten only the current Tab's canonical layout in depth-first
leaf order, choose the adjacent Panel, wrap at both boundaries, and delegate that exact target
through the same Panel focus Action. A singleton, stale source, or maximized Panel is unavailable,
so its chord falls through without crossing a Tab, terminal context, or window.

The positional focus Action validates one exact input from `1` through `10`, flattens only the
current Tab into canonical depth-first Panel-leaf order, and prepares the ordinary Panel focus
Action for the leaf at `position - 1`. It never clamps. Selecting the current Panel remains
available and returns the lower Action's `unchanged` result, including position one in a singleton;
a missing position, stale source, duplicate Panel identity, maximized layout, or missing lower
registration preserves state and the key event.

The four directional movement Actions reuse that exact neighbor resolver, then prepare one exact
source/target `workbench.panel.swap` Action. The lower transition exchanges the complete Panel
leaves while preserving split topology, weights, slot IDs, terminal identities, counters, and Panel
membership; the moved source remains focused. A missing neighbor, singleton layout, maximized Panel,
stale target, or missing lower registration performs no mutation and preserves the key event.

Panel equalization resolves only for an exact live target in a multi-Panel active Tab with no
maximized Panel, then prepares the lower `workbench.panel.equalize` Action. Its recursive unit model
preserves topology, order, Panel, Split, slot and terminal identities, membership, focus, counters,
and maximization state while assigning proportional weights at every split. An already equal layout
is an intentional available `unchanged` result and still consumes the admitted invocation; a
singleton, maximized, stale, or missing lower target is unavailable and preserves the key event.

A divider move resolves the nearest split on the arrow's axis that holds the exact focused Panel and
prepares the lower `workbench.panel.resize` Action with the matching size change. The Server keeps
every child at least ten percent; a move that would pass that limit is an available `unchanged`
result that still consumes the key, so a held chord stops at the limit without reaching the shell.
Action search and the current configurable shortcuts run the same moves; the panel menus leave
resizing to them and to dragging a divider, as the TUI's pane menu does. Electron keeps native
Reload and Force Reload menu commands clickable but does not register their accelerators, allowing
the renderer-owned current binding to resolve first.

## Shortcut settings discovery model

- **Problem and inputs:** The Settings catalog contains enough shortcuts that scanning every row is
  not a reliable discovery path. The local discovery surface accepts ordinary text, a typed shortcut
  representation, or one captured physical `KeyboardEvent`; the current localized row projection and
  complete effective binding table are trusted inputs, while input text and key events are transient
  and untrusted. An absent or whitespace-only query means the complete catalog.
- **Data, model, and ownership:** Web owns one ephemeral discovery state consisting of a mode
  (`text` or `recording`) and a query (`text` or one normalized chord). The pure resolver preserves
  catalog order and projects matching shortcut IDs. `KeyboardShortcutSettingsController` remains the
  sole binding writer; discovery receives its snapshot read-only and owns no storage, Action, or
  shortcut mutation capability.
- **Outputs and invariants:** Empty text returns every row. Ordinary text uses case-insensitive
  conjunctive terms across the localized action name, visible scope, availability and source, stable
  Action and shortcut IDs, and the formatted current chord. Modifier names, common Apple glyphs,
  physical key codes, and common key labels are searchable aliases. A captured chord compares the
  same canonical chord identity used by conflict detection and therefore returns only exact current
  matches. Zero matches produce the localized empty state; every nonempty result retains catalog
  order. Searching, capturing, clearing, cancelling, and unmounting never changes a binding or
  persistence record.

| Current mode | Event                                 | Next mode | Query and observable result                                                          |
| ------------ | ------------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| Text         | Text changes                          | Text      | Replace with a text query and immediately project matching rows                      |
| Text         | Start recording                       | Recording | Preserve the current query, focus the search field, and wait for one supported chord |
| Recording    | Supported chord                       | Recording | Replace with an exact chord query and show its current matching Action rows          |
| Recording    | Modifier-only, repeat, or composition | Recording | No-op; preserve the prior query                                                      |
| Recording    | Unsupported or modifier-free key      | Recording | Preserve the prior query and expose the localized invalid-chord guidance             |
| Recording    | Escape, Tab, or explicit stop         | Text      | Stop capture, retain the current query, and let Tab continue ordinary focus movement |
| Either       | Clear                                 | Unchanged | Replace the query with empty text and show the complete catalog                      |

Normal-mode Escape clears a nonempty query before the enclosing Settings surface may handle
Escape; empty-query Escape remains available to Settings. Starting a row's existing shortcut editor
stops discovery recording, and starting discovery recording cancels any row editor, so one focused
control owns physical-key capture at a time. The search field reports its result count as a polite
status and remains labeled independently of its placeholder.

The interaction adopts VS Code revision `cd429513258458bcbe37b17fe714874197fe2adf`'s distinction
between ordinary keybinding search and an explicit Record Keys mode. Orchbee deliberately records
one physical chord rather than VS Code's chord sequences, uses its own effective catalog and
localized metadata, and makes the recording path discovery-only rather than an editing command. A
sequence matches by either of its steps.

New Branch with Its Own Files and Open Existing Branch from the focused Panel (`workbench.worktree.active.create` and `workbench.branch.open`), the counterparts of the TUI's `Ctrl+B W` and `Ctrl+B O`, have no default key and run from Action search. Standard `Ctrl+Shift+W` already closes the active terminal and `Mod+Shift+O` shows keyboard hints, and a `Ctrl+Alt` chord types an AltGr character on many Windows layouts, so no chord carries the TUI's mnemonic without taking one from the terminal or another command.

## Text field editing

Browser and Desktop text inputs keep the platform's native editing. The TUI's shared readline keys
(`Ctrl+U`, `Ctrl+K`, `Ctrl+W`, `Ctrl+Y`, `Alt+B`, `Alt+F`, `Alt+D`; see the
[native line editor](../../orchbee/docs/native-line-editor.md)) are a host difference, not a gap:
browsers on Windows provide none of them, emulating them would take Control chords from the page
and Alt chords from AltGr layouts, and native selection, undo and input-method behavior would
diverge from the platform. No catalog entry claims them.

## Chord and conflict model

`@orchbee/keyboard-shortcuts` provides only the pure physical-chord mechanism. A chord contains one
supported `KeyboardEvent.code` and a normalized exact modifier set. `Mod` maps to Command on Apple
and Control on Standard platforms. Matching rejects extra modifiers, composition (including legacy
key code 229), repeats, unsupported codes, and modifier-only events. Formatting and conflict
identity come from the same normalized chord.

All catalog declarations can overlap: a Workbench shortcut and the shortcut for its focused
terminal can both be applicable. Their effective chords must therefore be globally unique, which a
shortcut the person set keeps by taking precedence: a default on its chord has none while that
shortcut holds it and gets it back once the shortcut leaves it. The default's row keeps its chord,
recorder and height with a warning marker whose tooltip names that shortcut, whose own row names
the default in turn; menus and Action search show no keys for the default. Only an edit onto a chord
another shortcut the person set holds conflicts. It changes neither memory nor storage and identifies, on the
Settings notice line, the conflicting Action, scope, binding source, and availability condition. During dispatch, the owning Action adapter resolves
current availability before execution or `preventDefault()`; an unavailable binding falls through
to the terminal or browser.

Where the File Bar is offered, Settings also lists the File Bar family's rows with their scope and
availability, and records each under its scope's rule. Their conflicts follow the resolution walk
instead of global uniqueness: the same keys in the same scope conflict, where the window scope holds
every catalog chord and every `shell` row, and a narrower row with a wider binding's keys is a
shadow that the row notes. A default gives way, as above, wherever it would conflict with a binding
the person set or shadow it, so a File Bar default never blocks a window shortcut that a release
without the File Bar stored on its keys. A picker's dialog keeps every key the picker does not bind,
so a picker's row neither shadows nor gives way to a wider binding. A `shell` row that yields to terminals, `yieldsToTerminal`, applies
everywhere in the window but a focused terminal and its find bar, which the listener leaves it out
for; it therefore shares its keys with a terminal's own shortcut, which applies only there, as
Standard Find in Files shares `Ctrl+Shift+F` with Find in terminal, and Settings names that
availability. Keys no press could reach are refused: a sequence in the window or a
picker, and a lone `Mod+K` where it starts one.

A configured command's direct key sits outside this catalog and is not a conflicting edit: it takes
a default's chord and yields to one the person set (see [Workbench](workbench.md)). Web resolves that
once, from the claims `keyboardShortcutClaims` projects, and hands the one result to both the
Workbench and Settings. A Settings row whose default a configured command holds keeps its chord,
recorder and height: a warning marker before the chord, whose tooltip and accessible description
say which command uses that chord. Recording an override gives the person's chord back to the
shortcut and removes the marker, and Reset brings it back.

Workbench owns formatting for its bindings. Projected-terminal owns its binding defaults and
dispatch, while Web projects only its current action-to-label map through a read-only Workbench
port. This preserves dependency direction: Workbench never imports an application-owned shortcut
catalog. A command menu entry stores an optional effective label and both shared menu renderers use
their UI primitive's trailing shortcut slot. Action search receives the same projector, including
terminal Actions discovered from descendant scopes.

## Persistence and recovery

A window without the File Bar's offer reads and writes
`orchbee:web:keyboard-shortcut-overrides:v1`, a strict record:

```json
{
	"version": 1,
	"overrides": [
		{
			"shortcutId": "workbench.search.all.open",
			"chord": { "code": "KeyY", "modifiers": ["mod", "shift"] }
		}
	]
}
```

Only Custom values are stored, ordered by shortcut ID. Unknown fields or IDs, duplicates, unsorted
entries, noncanonical modifiers, unsupported codes, excessive entries, and two overrides that
conflict invalidate the complete v1 record and restore platform defaults. An entry whose chord has
since become its shortcut's default leaves that shortcut at its default, so no change of defaults
discards what the person set. A write
failure keeps the immutable session binding active, reports that it was not saved, and retries on
the next legal change. Restoring one item removes its override.

A legal edit commits its complete immutable session binding before calling storage. Writes are
serialized per controller: storage reentry derives the next edit from that committed binding, and
only the latest pending complete record is written after the active call returns. A superseded or
disposed write cannot replace the current snapshot or clear a newer failure. An update returning
while its write is still queued reports `applied-session-only`; disposal drops queued writes.

Where the File Bar is offered, `orchbee:web:keyboard-shortcut-overrides:v2` holds every override as
steps, `{ "version": 2, "overrides": [{ "shortcutId": "…", "steps": [chord] }] }` with one or two
chords per entry, ordered by shortcut ID. Each write first stores the window overrides alone as the
v1 record and only then v2, so v1 is never older than v2 and a window that reads only v1, as every
release up to 0.1.0-beta.26 does, keeps what this one set. A read prefers v2; without one it reads
v1 as one-step bindings in memory and writes nothing. A valid v1 whose window overrides differ from
v2's was written since by such a window, so the read takes v1's window overrides, with each of v2's
File Bar overrides that does not conflict with them. Both records are kept this way with no end set; ending v1
is a decision of its own. A v2 record is invalid under the v1 rules and also when a window entry has
two steps or a File Bar entry holds keys its scope could never reach.

Missing data uses platform defaults; invalid records report an issue and use defaults. The
`keyboard-shortcut-overrides` name avoids accepting a shape-compatible development record from the
old `keyboard-shortcuts:v1` key, which is neither read, migrated nor deleted.

The Desktop composition creates and disposes one controller against its origin-local storage and
passes the controller's narrow binding source through
`ProjectedTerminalSurfaceCapability`. Event handlers read the current table at dispatch time, so a
change does not remount Workbench, replace an attachment, or reopen a Host connection.

## Maintenance checks

```sh
pnpm --filter @orchbee/keyboard-shortcuts typecheck
pnpm --filter @orchbee/keyboard-shortcuts test
pnpm --filter @orchbee/web typecheck
pnpm --filter @orchbee/web test
```
