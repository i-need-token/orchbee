# Frontend Menus

## Ownership

This standard governs Dropdown Menus, Context Menus, Menubars, submenus, and their triggers across
runnable frontends.

| Responsibility                                                | Owner                                       |
| ------------------------------------------------------------- | ------------------------------------------- |
| Action identity, availability, ordering, and invocation       | The feature action model                    |
| Menu roles, focus movement, dismissal, and collision handling | `@orchbee/ui` primitives                    |
| Trigger disclosure and owning-row interaction state           | The narrowest feature component             |
| Geometry, icon sizes, colors, surfaces, and focus indication  | Repository frontend standards and tokens    |
| Product labels, accessible names, and shortcut presentation   | `@orchbee/i18n` and the owning action model |

Use the action projection contract in [`actions.md`](actions.md) when one operation is available
from a button, an ellipsis menu, a Context Menu, a shortcut, or a command surface. Feature code does
not implement parallel mutations for those invocation paths.

## Triggers and placement

- Give every icon-only trigger an accessible name independently of its Tooltip. Follow
  [`tooltips.md`](tooltips.md) when a visible action hint is useful.
- In a left sidebar, an add or ellipsis trigger opens its anchored menu from the trigger's physical
  right edge with their block-start edges aligned. Only when the full reference menu width and edge
  clearance cannot fit on the right may it fall back to the trigger's block-end edge with their
  inline-end edges aligned, placing the surface toward the lower left. Collision handling may
  still shift the selected placement to keep the surface visible.
- Outside a left sidebar, an add or ellipsis trigger opens its anchored menu from the trigger's
  block-end edge. It aligns to the inline-end edge unless the owning feature's current authority
  explicitly requires inline-start alignment. Collision handling may flip or shift the surface to
  keep it visible.
- A Context Menu opens at the pointer or long-press location. Suppress the platform menu only
  inside a trigger that owns a product Context Menu, and leave it to a text field in such a trigger,
  whose text it cuts, copies and pastes: stop the field's `contextmenu` event before the trigger
  hears it. On Desktop the platform menu is the one Main opens for text fields, selected text and
  web pages. A code editor used as a field, which the platform does not take for one, shows its own
  menu with the same commands.
- Opening a Context Menu does not activate, select, expand, or navigate the owning object unless
  that change is an explicit action.
- The click that opens a Context Menu chooses nothing in it. macOS opens the menu as the button goes
  down, so a hand that slips a few pixels lets go over a row. The shared primitive leaves the menu
  open at a release that soon; a longer press, let go over a row, chooses it.
- React passes a portaled menu's events through the component that renders it, so an owning row,
  Tab, or header that selects, drags, or captures the pointer on a press acts only on a press whose
  target lies inside its own element; a press in its open menu belongs to the menu.
- Drive hover, focus, and open presentation from CSS and primitive state attributes. Do not mirror
  pointer hover in feature state or leave a stale open-state class after dismissal.
- Opening or closing a menu moves neither its trigger nor anything beside it. While the menu is
  open, the primitive places focus guards beside its trigger, so no style that sizes or places the
  trigger or a neighbor depends on their adjacency (`+`, `:has(+ …)`) or on the trigger's position
  among its siblings (`:first-child`, `:last-child`, `:only-child`).

| Trigger state                                     | Required presentation                                                       |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| Ellipsis row at rest                              | Ellipsis hidden                                                             |
| Owning row hovered or focus enters the row        | Row uses its hover surface; ellipsis appears with the muted icon role       |
| Ellipsis directly hovered, focused, or menu open  | Ellipsis uses the primary icon role                                         |
| Ellipsis or matching Context Menu open            | Owning row and trigger retain their open presentation until the menu closes |
| Empty section with an add action                  | Add trigger remains visible                                                 |
| Populated section at rest                         | Add trigger hidden                                                          |
| Pointer or focus within the populated section     | Add trigger visible                                                         |
| Add menu open, including pointer movement into it | Add trigger remains visible until the menu closes                           |

## Content and geometry

- Dropdown, Context, Menubar, and submenu surfaces use `--ob-ref-size-menu` (`250px`) and shrink
  only when the available viewport is narrower. Consumers do not assign one-off menu widths.
- A File Bar or file overlay menu, its submenus included, and any menu its rows lead are one
  exception: they use `--ob-ref-size-menu-wide` (`320px`), so a two-chord shortcut such as
  `Ctrl+K Ctrl+Shift+C` stays on its row, and shrink the same way.
- A menu holding a group whose rows end in columns, as Change machine's list of machines does, is
  the other: it is as wide as the group's labels and columns need, never narrower than
  `--ob-ref-size-menu`, and where the room is narrower the rows' labels give way first; a window
  too narrow to leave the labels room to tell rows apart shows them alone.
- The Git Graph's menus, whose rows may end in why they cannot run, are as wide as their rows need
  and never narrower than `--ob-ref-size-menu`.
- A row whose label loses its point when it is cut, as New Branch with Its Own Files (Worktree)…
  does, widens its menu the same way.
- A submenu of things a person named, such as branches, whose rows end in where each is, uses
  `--ob-ref-size-menu-wide`. What tells such a row from its neighbors comes first in that ending, as
  the ending may be cut too.
- A menu that offers one kind of thing among others, and more of it than fits at a glance, lists the
  few most used ones itself and ends them with one row whose submenu holds the rest. A pick moves no
  row of it.
- A menu that lists a whole catalog heads it with `MenuSearch` from `@orchbee/ui`, which holds the
  keyboard wherever the pointer rests in the menu and scrolls the rows, and nothing else of the menu,
  at `--ob-ref-size-menu-list`. What else such a menu offers stands below the rows and stays in sight.
  A list whose length varies has the field only while it holds more rows than that height shows.
  A row is found by what it shows, or by another name of the same thing, never by a text the menu
  leaves out: a match nobody can see the reason of reads as a search that does not work.
- Use the shared overlay surface, radius, shadow, padding, and collision behavior from
  `@orchbee/ui`; feature styles do not redraw the menu container.
- The primitives show every menu in `--ob-ref-layer-modal`, above a modal or an overlay it opens from
  or over. Features do not assign a menu a layer or a `z-index`.
- Every actionable command has a leading semantic `ProductIcon`. A checkbox or radio selection
  indicator may replace it only when the command has no separate action metaphor.
- Group labels and separators are structural and do not receive decorative action icons.
- A context menu holds only the frequent Actions of its target; lower-frequency Actions stay
  discoverable in Action search.
- A File Bar or file overlay menu instead follows its VS Code counterpart: the items VS Code shows
  there, in VS Code's groups and order, with a leading icon only where VS Code shows one. The rows
  such a menu ends with that are Orchbee's own, as the File Bar's Area commands, carry their icon
  like every other command. A parity
  test holds the menu to VS Code at a pinned commit and names each VS Code item the menu leaves out,
  with the reason. The other rules here still apply.
- When one action model has a dropdown trigger and a context-menu trigger, both menus show the same
  entries in the same order, and a destructive entry asks for the same confirmation by pointer and
  by keyboard.
- Localize labels and accessible names. A visible shortcut uses the action's platform-formatted
  binding rather than a glyph embedded in translated copy.

| Slot                     | Size                             | Contract                                                         |
| ------------------------ | -------------------------------- | ---------------------------------------------------------------- |
| Leading command icon     | `--ob-ref-size-icon-md` (`16px`) | Same aligned slot for commands and submenu triggers              |
| Label                    | Menu foreground                  | Does not change color between default, hover, and active states  |
| Shortcut or metadata     | Trailing aligned slot            | Muted at rest; never replaces the accessible action name         |
| Column cell              | As wide as its column            | Ends under the column's name in the group heading; muted at rest |
| Submenu disclosure arrow | `--ob-ref-size-icon-sm` (`14px`) | Trailing only; not treated as the command's semantic icon        |
| Arrow to the browser     | `--ob-ref-size-icon-sm` (`14px`) | Trailing only, in the place of a shortcut                        |

Facts that rows are compared by, such as what each machine has free, stand in columns the group's
heading names, each figure in digits of one width, rather than in the trailing slot, which keeps a
single short value. A row's accessible name says its cells in words.

A row that opens a page in the system browser says so before the press: by `link-external` as its
leading icon, or, where that icon is the site's own mark, by the arrow to the upper right at its end
and in its accessible name.

A row stays on one line. Where its label and its trailing slot do not both fit, the label gives way
first, down to two fifths of the row, then the trailing slot, each cut with an ellipsis, while the
row's accessible name keeps both whole. What tells rows apart, such as where an Area sits, stands in
the trailing slot, so a name gives way before it. A phrase that says why a row is unavailable, such as
that the Agent is still at work, is too long for that slot: it stands under the label, whole, in the
small label type. So does what a click leads to, in a menu that opens where nothing shows it yet, as
in a window without any Workspace; then every row of the menu says it. Elsewhere the label alone has
to say what a row does.

Use separators to express meaningful groups, including separation of destructive commands when
their consequence requires it. Do not add lines around individual menu items.

## Interaction states

| State                                      | Surface and foreground contract                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| Default                                    | Transparent item surface; normal label; muted leading icon                             |
| Hover, keyboard highlight, or active       | Shared interaction surface; label unchanged; leading icon promoted to label foreground |
| Open submenu trigger                       | Same presentation as hover or active                                                   |
| Pointer inside an open submenu             | Parent submenu trigger retains its open presentation                                   |
| Disabled                                   | Disabled foreground; no hover or pressed promotion                                     |
| Destructive default and interaction states | Danger roles from the shared primitive; never arbitrary red overrides                  |

- `ArrowUp` and `ArrowDown` move between enabled items; `Home` and `End` move to the first and last
  enabled items.
- `Enter` or `Space` invokes a command or opens a submenu. Logical forward and backward arrow keys
  open and close submenus according to writing direction.
- `Escape` closes the deepest open menu first. Closing the root menu restores focus to an explicit
  trigger; a Context Menu restores focus without changing the owning object's semantic state. A trigger revealed only by hover cannot take restored focus once the pointer has left it, so the owning row's always-visible focus target takes it instead. A menu that a press opened on the frame of a terminal or an editor gives focus back to that content when it had it before the press.
- Pointer movement from a submenu trigger into its submenu does not clear the parent highlight or
  close the submenu because the trigger is no longer physically hovered.
- Focus indication remains fully visible after dismissal; do not repair clipping with arbitrary
  `z-index` or local focus-ring offsets.

## Verification

A menu change keeps these outcomes; [`TESTING.md`](../TESTING.md) decides the tests.

- One action model serves the ellipsis trigger and `contextmenu`, and right-click has no navigation
  side effect.
- The keyboard alone traverses, invokes, and dismisses; `Escape` closes each path and nested menus
  one level at a time; focus returns to the trigger.
- A parent trigger keeps its open state while its submenu is active, and a section disclosure keeps
  its open menu until dismissal and cleans up after it.
- A menu opens fully visible: on the right in the sidebar when it fits and at the lower left
  otherwise, and above an owning dialog, where it stays pointer operable, as it does over an owner
  that drags or selects on a press.
- Opening and closing a menu moves neither its trigger nor its neighbors, so a press released
  anywhere on the trigger leaves its menu open, at a window edge too.
