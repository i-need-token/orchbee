# Frontend Visual Foundations

## Authority and scope

This document owns the selection rules for typography, text hierarchy, spacing, radius,
controls, icons, borders, and surfaces in Orchbee-authored GUI product interfaces. Read it before
authoring or reviewing CSS in `apps/*` or `packages/*`. The registry and token-tier mechanics
remain authoritative in [`design-tokens.md`](design-tokens.md).

Shared GUI/TUI meaning, hierarchy, and visual correspondence follow
[`INTERFACE-DESIGN.md`](../INTERFACE-DESIGN.md); this document owns their CSS presentation.

The compact desktop values below are the accepted light-theme baseline for Orchbee-authored product
interfaces.
Theme-dependent values such as `#141414` are baseline mappings, not colors to repeat in component
CSS: product code consumes their `--ob-sys-*` roles and each theme supplies the concrete mapping.
Change a baseline only through the owning token, documentation, component, and Story in the same
reviewed change; do not introduce a local product override.

Tailwind replacement tokens and shadcn compatibility aliases do not expand the product
authoring vocabulary. New Orchbee-authored CSS uses only the semantic roles and approved
reference-token subsets defined here.

## Selection rules

- Choose typography and color by meaning, never by visual resemblance to another element.
- Use the smallest role that truthfully represents the content hierarchy; do not reduce a role
  merely to fit more content.
- Use one registered spacing or radius token. Raw values and calculations that create a new
  nominal value, such as an `11px` radius, are forbidden.
- Keep related items closer than unrelated items. An outer group gap must be at least as large as
  the gaps inside that group.
- Prefer `gap` for sibling relationships, container `padding` for insets, and `margin` only when
  neither owner can express the relationship.
- If no role fits, stop and propose a token change. Do not borrow a status color, compatibility
  alias, or unrelated size because its current value looks correct.

The style contract enforced by `pnpm lint:styles` rejects raw visual values and unregistered
custom properties. Semantic misuse still requires review against this document.

## Typography scale

Consume typography through the complete `--ob-sys-typography-*` shorthand. Do not combine a
font size from one role, line height from another, or a local font weight. HTML heading levels
express document structure; visual heading roles express presentation, so they do not need to
have matching suffixes. A role that is tracked carries its letter spacing in a paired `-tracking`
token, consumed as [`design-tokens.md`](design-tokens.md#semantic-coverage) describes; the roles
in the table below have none.

| Variable                              | Baseline default  | Use when                                                                           | Do not use when                                           |
| ------------------------------------- | ----------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `--ob-sys-typography-body-sm`         | `400 13px/18px`   | Default dense desktop UI, navigation, setting rows, descriptions                   | Long reading content needs a more relaxed line box        |
| `--ob-sys-typography-body-md`         | `400 14px/20px`   | Multi-line help, onboarding copy, and less dense product surfaces                  | A compact toolbar or ordinary settings row                |
| `--ob-sys-typography-body-lg`         | `400 16px/24px`   | Short introductory copy in an empty state or first-run experience                  | Routine shell chrome or data-dense content                |
| `--ob-sys-typography-body-xl`         | `400 20px/28px`   | Short product-introduction lead text                                               | Dense application body text                               |
| `--ob-sys-typography-display-sm`      | `600 48px/54px`   | Product-introduction section headings and narrow hero headings                     | Persistent application chrome                             |
| `--ob-sys-typography-display-md`      | `600 60px/67.5px` | Product-introduction hero headings at intermediate widths                          | Ordinary application screens                              |
| `--ob-sys-typography-display-lg`      | `600 72px/81px`   | Wide product-introduction hero headings                                            | Ordinary application screens                              |
| `--ob-sys-typography-control-sm`      | `400 13px/18px`   | Buttons, fields, selects, field labels, and other terse control text               | Body copy or page navigation                              |
| `--ob-sys-typography-label-xs`        | `400 11px/16px`   | Low-priority metadata in persistent panel chrome                                   | Controls, section labels, or truncation workarounds       |
| `--ob-sys-typography-label-sm`        | `400 12px/16px`   | Section labels and quiet category headings                                         | Body descriptions or clickable control labels             |
| `--ob-sys-typography-label-sm-strong` | `600 12px/16px`   | An emphasized label among others set in `label-sm`, such as a list's group heading | General emphasis or a heading                             |
| `--ob-sys-typography-label-md`        | `500 13px/18px`   | A name, a value, or a compact label needing explicit emphasis                      | Buttons, fields, page titles, or explanatory paragraphs   |
| `--ob-sys-typography-label-lg`        | `500 14px/20px`   | Prominent control labels and a primary panel toolbar                               | A substitute for a heading                                |
| `--ob-sys-typography-heading-xs`      | `400 14px/20px`   | Compact one-task Dialog or card title with established spatial hierarchy           | Page, settings, or primary panel title                    |
| `--ob-sys-typography-heading-sm`      | `500 16px/20px`   | Page title, settings title, or primary panel title                                 | Every card or row title                                   |
| `--ob-sys-typography-heading-md`      | `600 20px/28px`   | Major onboarding section or a page with stronger hierarchy                         | Dense desktop settings or navigation                      |
| `--ob-sys-typography-heading-lg`      | `600 24px/32px`   | Empty-state title or focused first-run step                                        | Persistent application chrome                             |
| `--ob-sys-typography-heading-xl`      | `700 36px/40px`   | Rare hero or product-introduction statement                                        | Ordinary application screens                              |
| `--ob-sys-typography-figure-lg`       | `500 24px/32px`   | One of the few numbers a page is opened for                                        | A number in a row, or a heading                           |
| `--ob-sys-typography-code-sm`         | `400 12px/16px`   | Inline code, compact identifiers, and code-like metadata                           | Specialized cell rendering or normal prose                |
| `--ob-sys-typography-code-md`         | `400 14px/20px`   | Code blocks, commands, logs, and adjacent read-only information                    | An interactive content canvas that owns its font settings |
| `--ob-sys-typography-code-editor`     | `400 12px/16px`   | Lines of a file shown outside an editor, in the face the editors set them in       | Code in an answer, or an editor, which sets its own text  |
| `--ob-sys-typography-code-terminal`   | `400 12px/16px`   | Rows of a terminal shown as text outside one, with the symbols its programs draw   | Code, or a terminal, which owns its font settings         |

Apply these hierarchy rules:

- The shared UI stylesheet applies WebKit antialiasing and macOS Firefox grayscale smoothing at
  the page boundary. Components must not override font smoothing locally.
- Latin interface text is set in a Mac's own interface fonts where the system has them and in the
  product's own face, Inter under the family `Orchbee Interface`, everywhere else. A client
  registers that face and waits for it before its first view, so text is measured and shown in the
  face it keeps; text beyond its Latin range keeps the system's fonts.
- Start with `body-sm` for compact desktop product UI.
- Keep a title and its supporting description at different roles or colors; do not make both
  larger.
- Use `label-*` for terse interface labels, not as a general method for making text bold.
- Use at most three visible type sizes in one persistent panel. Additional hierarchy should come
  from text color, spacing, or grouping.
- Do not shrink text to solve truncation. Wrap, truncate with an accessible full value, or change
  the layout.
- A specialized content renderer's glyph size and line height are renderer settings, not UI
  typography tokens.
- One-line text beside an icon or row tool centers on the icon's center line, not on its line box.
  Trim the text box with `text-box: trim-both cap alphabetic`, shift it by
  `translate: 0 var(--ob-ref-text-icon-center-shift)`, and keep
  `padding-block: var(--ob-ref-space-1)` so ascenders and descenders stay inside a truncation clip.
  The shift raises the cap-height box by a quarter of its difference from the x-height, so faces
  that set lowercase low, such as Segoe UI, still read as centered.

## Text hierarchy

Text hierarchy describes information priority, not interaction state. Primary, secondary, and
tertiary text normally keep the same typography role within a row and differ by semantic color.
In the expressions below, `color @ N%` means
`color-mix(in srgb, color N%, transparent)`.

| Level         | Variable                          | Light baseline  | Use when                                                                  |
| ------------- | --------------------------------- | --------------- | ------------------------------------------------------------------------- |
| Heading       | `--ob-sys-color-text-heading`     | `#141414 @ 92%` | Page and panel headings                                                   |
| Primary       | `--ob-sys-color-text-primary`     | `#141414 @ 92%` | Task-critical content, row titles, values, user content, and control text |
| Secondary     | `--ob-sys-color-text-secondary`   | `#141414 @ 76%` | Descriptions and supporting copy directly attached to primary content     |
| Section label | `--ob-sys-color-text-label`       | `#141414 @ 76%` | Category and section labels                                               |
| Tertiary      | `--ob-sys-color-text-muted`       | `#141414 @ 62%` | Timestamps, low-priority metadata, hints, and de-emphasized context       |
| Placeholder   | `--ob-sys-color-text-placeholder` | `#141414 @ 32%` | Hint in an empty editor, a composer, or a surface's own search            |
| Disabled      | `--ob-sys-color-text-disabled`    | Theme-mapped    | Unavailable content or controls                                           |
| Inverse       | `--ob-sys-color-text-inverse`     | Theme-mapped    | Text on an inverse semantic surface                                       |

Use primary text for the information a user must read to make the next decision. Use secondary
text when removing the copy would reduce understanding but not change the available action. Use
tertiary text when removing it would not block the task. Placeholder text is not a fourth
information level and must never carry persistent instructions or required data.

Do not set `opacity` on a text container to create hierarchy: it also fades icons, descendants,
focus indicators, and status colors. Apply the semantic color to the exact text or icon instead.
Status and link colors communicate meaning or interaction and must not replace a hierarchy level.

Persistent navigation uses secondary text and icon roles at rest, except the name of the unit a list
is made of, such as a Workspace's, which is primary so that the list reads by it. Hover, keyboard
focus, and the current or active state use primary text and icon roles. Hover and active share the
same foreground roles; the persistent selection surface, not darker text, distinguishes the active
destination.

Menu content, trigger disclosure, and nested interaction states follow [`menus.md`](menus.md).

## Spacing scale

Only the spacing tokens below are approved for product-authored margin, padding, and layout gaps.
The same relationship uses the same token across components. Values above `32px` are page-level
tools and require visible whitespace to be an intentional part of the composition.

| Variable             | Value  | Use when                                                               |
| -------------------- | ------ | ---------------------------------------------------------------------- |
| `--ob-ref-space-0`   | `0`    | Joined edges, flush layout, or intentionally removing a gap            |
| `--ob-ref-space-0-5` | `2px`  | Hairline-adjacent optical correction or extremely tight icon detail    |
| `--ob-ref-space-1`   | `4px`  | Focus offset, tight icon detail, or compact vertical separation        |
| `--ob-ref-space-1-5` | `6px`  | Dense icon-label gap or inset where `8px` is visibly too loose         |
| `--ob-ref-space-2`   | `8px`  | Default icon-label gap, compact inset, or adjacent compact controls    |
| `--ob-ref-space-2-5` | `10px` | Compact row inset or intermediate separation in dense chrome           |
| `--ob-ref-space-3`   | `12px` | Compact stack gap, control group gap, or dense row horizontal inset    |
| `--ob-ref-space-4`   | `16px` | Default card/panel inset and standard gap between related blocks       |
| `--ob-ref-space-5`   | `20px` | Comfortable horizontal separation inside a row or toolbar              |
| `--ob-ref-space-6`   | `24px` | Panel/page gutter or separation between distinct groups in one section |
| `--ob-ref-space-8`   | `32px` | Separation between page sections                                       |
| `--ob-ref-space-10`  | `40px` | Page top inset or large break between unrelated regions                |
| `--ob-ref-space-12`  | `48px` | Centered composition or deliberately spacious page region              |
| `--ob-ref-space-16`  | `64px` | Empty-state breathing room or major first-run region                   |

Choose spacing by relationship:

- Within one atomic control, use `space-0-5` through `space-2`.
- Between elements of one component, start with `space-1-5`, `space-2`, or `space-3`.
- For a card or panel inset, start with `space-4`; use `space-6` only when the surface is not
  density-sensitive.
- Between related groups in one section, use `space-4` or `space-6`.
- Between independent sections, use `space-8` or more.
- A repeated list or stack uses `gap`; it does not give every child arbitrary bottom margin.
- Horizontal and vertical insets may differ when density requires it, but repeated instances of
  the same component must use the same pair.
- `calc()` may resolve structural geometry, such as subtracting a border from a fixed control,
  but must not manufacture a reusable visual value that is missing from this scale.

Spacing tokens do not double as arbitrary width or height tokens. Use control-size, icon-size,
container, or an owned `--ob-comp-*` geometry slot when the decision is size rather than space.

## Radius scale

New Orchbee-authored product CSS uses only this approved radius subset. Other registered radius
tokens exist for Tailwind or shadcn compatibility and are not additional design choices.

| Variable                | Value    | Use when                                                          |
| ----------------------- | -------- | ----------------------------------------------------------------- |
| `--ob-ref-radius-none`  | `0`      | Edge-to-edge content surfaces, joined rows, and internal dividers |
| `--ob-ref-radius-sm`    | `4px`    | Tiny badges, compact tags, and subtle inline surfaces             |
| `--ob-ref-radius-ui-sm` | `6px`    | Compact controls, small icon buttons, and the tile of a list row  |
| `--ob-ref-radius-ui-md` | `8px`    | Standard controls and dense tree-navigation rows                  |
| `--ob-ref-radius-ui-lg` | `10px`   | Standalone navigation selections, menus, overlays, shell sheets   |
| `--ob-ref-radius-xl`    | `12px`   | Grouped settings cards and medium content cards                   |
| `--ob-ref-radius-2xl`   | `16px`   | Dialogs and large floating surfaces that need stronger separation |
| `--ob-ref-radius-full`  | `9999px` | Avatars, status dots, circular controls, and intentional pills    |

Apply these radius rules:

- `11px`, `13px`, and every other unlisted radius are invalid even when they appear visually
  close to an approved value.
- Inputs and buttons use the radius owned by their UI component; consumers do not override it
  per screen.
- A grouped list rounds the outer container. Internal rows remain square so the group reads as
  one object.
- A nested visible surface uses the same radius as its parent or the next smaller approved radius;
  it never exceeds its parent radius. Where a rounded surface stands inside another with a small
  even gap, the two corners share a center: the outer radius is the inner one plus the gap, so the
  gap is as wide around the corner as along the sides. Such an outer radius is a component token
  that adds the inner radius, the gap and the border in a `calc()`, as
  `--ob-comp-floating-frame-radius` does; it is the one radius that may fall between the approved
  values, and it is never written as a number.
- A popup's edge never lies on another surface's edge: it stands at least a gap inside it.
- Use `radius-full` only when the geometry is actually circular or pill-shaped, not to avoid
  choosing a component radius.
- Do not add radius to an edge-to-edge content surface, navigation rail, or main pane merely to make
  it look like a card. The Workbench's sheets are the shell's own exception: what an Area shows
  stands on a sheet set into the window's ground, rounded by `--ob-comp-workbench-sheet-radius`.

## Control, icon, overlay, and scrollbar sizes

Control, icon, and overlay sizes are finite because inconsistent chrome makes the shell feel
unstable. Component consumers select a documented component `size` variant instead of assigning
width or height locally.

| Variable                           | Value   | Use when                                                                       |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `--ob-ref-size-control-2xs`        | `18px`  | Row tool inside a dense navigation row, such as fold, add, more, or close      |
| `--ob-ref-size-control-xs`         | `24px`  | Small button, inline action, compact icon button, or dense utility control     |
| `--ob-ref-size-control-sm`         | `28px`  | Toolbar, compact select, or secondary desktop control                          |
| `--ob-ref-size-control-navigation` | `30px`  | Persistent sidebar navigation rows that need a distinct compact rhythm         |
| `--ob-ref-size-control-md`         | `32px`  | Default button, input, select, and ordinary interactive control                |
| `--ob-ref-size-control-lg`         | `36px`  | Primary field, prominent action, or deliberately comfortable desktop input     |
| `--ob-ref-size-icon-xs`            | `12px`  | Status glyph, badge icon, compact metadata, or subordinate indicator           |
| `--ob-ref-size-icon-sm`            | `14px`  | Default product, navigation, menu, field, toolbar, and button icon             |
| `--ob-ref-size-icon-md`            | `16px`  | Deliberately emphasized icon with an explicit component requirement            |
| `--ob-ref-size-icon-navigation`    | `18px`  | Icon that stands alone in a slot of the window's narrow bar                    |
| `--ob-ref-size-icon-lg`            | `20px`  | Prominent standalone action or empty-state support icon                        |
| `--ob-ref-size-dialog`             | `480px` | Default form and confirmation dialogs; constrained by viewport size            |
| `--ob-ref-size-menu`               | `250px` | Dropdown, context, menubar, and submenu surfaces; constrained by viewport size |
| `--ob-ref-size-menu-wide`          | `320px` | File Bar and file overlay menu surfaces; constrained by viewport size          |
| `--ob-ref-size-scrollbar-track`    | `12px`  | Native scrollbar layout box on either axis                                     |
| `--ob-ref-size-scrollbar-thumb`    | `6px`   | Native scrollbar thumb across rest, hover, and pressed states                  |

Use one icon size within a control. A `control-2xs` row tool, in a row or in a section heading,
uses `icon-sm`, or `icon-xs` for a fold chevron beside compact text; a
dense `control-xs` or `control-sm` normally uses `icon-xs` or `icon-sm`; a default `control-md`
normally uses `icon-sm` or `icon-md`. An icon next to text
uses a `space-1-5` or `space-2` gap. Do not enlarge a decorative icon to create emphasis; promote
the action or text role instead. The visible control may be `24px` while its reusable component
provides a larger invisible pointer hit area; visual density and touch accessibility are separate
responsibilities.

An icon-only button is one tile wherever it stands: `control-sm` in a row of Tabs or a column's top
row, `control-xs` in a Panel's bar, `control-2xs` inside a navigation row, each with an `icon-sm`
glyph; a [list row and a section heading](#list-rows-section-headings-and-labels) take the
`control-2xs` tile too. At rest it has no fill and takes the secondary icon role, or the muted one in a Panel's bar.
Under the pointer, and while the menu it opens is shown, it takes `--ob-sys-color-surface-hovered`
and its glyph `--ob-sys-color-icon-hover`, on the ground as on a sheet and in both themes; a row
tool follows its row and takes the primary icon role. A button that shows something switched on, as
Restore does on a maximized Panel, stands on the selected surface and takes that surface's hover
step. Two icon buttons side by side are two tiles a gap apart, never halves of one, so each lights
alone. Every one names itself in a tooltip under [`tooltips.md`](tooltips.md).

A switch between the views of one thing, as Preview and Code of a file or the two lists of a page,
is one track with its choices in it: `--ob-sys-color-surface-subtle` with `space-0-5` of padding, as
tall as the icon buttons it stands beside, `control-xs` in a Panel's bar or a page's toolbar and
`control-sm` in a row of Tabs. The track takes `radius-ui-sm` at `control-xs` and `radius-ui-md` at
`control-sm`, and a choice that radius less the padding. Choices read in `control-sm` type and the
secondary text role; the one under the pointer takes the primary role, and the chosen one the
primary role on `--ob-sys-color-surface-canvas`. The track has no border and the chosen choice no
shadow.

### Native scrollbars

The shared UI base layer normalizes CSS-native scrollbars across product applications. The track
remains transparent. The thumb stays centered inside the `12px` layout box as a `6px` fully rounded
shape across rest, hover, pressed, and dragging states. Rest, hover, and pressed states use `--ob-sys-color-scrollbar-thumb`,
`--ob-sys-color-scrollbar-thumb-hover`, and `--ob-sys-color-scrollbar-thumb-pressed`. Firefox uses
its native `thin` geometry with the same semantic thumb and track colors.

Apply this contract through the shared stylesheet rather than repeating pseudo-element selectors
in product CSS. A component may hide a native scrollbar only when the interaction remains
scrollable and the component already owns a documented hidden-scrollbar variant. Canvas-rendered
terminal scrollbars and purpose-built overlay scrollbars are separate component behavior and do
not inherit this native-scrollbar geometry.

## Borders and surfaces

Use `--ob-ref-border-width-default` (`1px`) for dividers and ordinary outlines. Use
`--ob-ref-border-width-strong` (`2px`) for a deliberately emphasized boundary. Do not use a thicker
product border without a component-specific requirement.

**A place to type in** is one hairline on whatever it stands on, and only the line's color answers:
`--ob-sys-color-border-default` at rest, `--ob-sys-color-border-strong` under the pointer,
`--ob-sys-color-border-focus` while it has the keys, and `--ob-sys-color-status-danger` while what
it holds is not valid, the keys there or not. It gets no second line, no glow, no fill, and no other
size, and one that cannot be used fades as a whole. Its placeholder takes the muted text role,
because it is often the only name in sight. What opens a list of choices, a select or a combobox,
rests as a field and stands raised, on the overlay surface, while its list is open. The search that
heads a menu or a surface of its own has no line at all.

**Keyboard focus on what is pressed** is one solid line, `--ob-sys-focus-ring-width` wide in
`--ob-sys-color-border-focus`, inside the control's own edge, for the keys alone and never as a
translucent halo. Where a line inside cannot be told from the control, on a button filled with the
action color, a checkbox, or a switch, it stands `2px` outside, and it stands around text that is
a link. The base layer of `@orchbee/ui` draws it for every element, so a component writes no more
than another offset.

A keyboard-focus indicator remains complete and unobscured in every layout state, including after
a menu or Dialog restores focus to its trigger. Dense controls and controls placed against a
scrolling or clipping boundary use inset focus geometry so the indicator does not depend on space
outside the control. Do not repair a clipped focus indicator with local offsets or arbitrary
`z-index` escalation; choose geometry that stays inside the owning control or reserve explicit
layout space for an outer indicator.

| Variable                                | Light baseline  | Use when                                              |
| --------------------------------------- | --------------- | ----------------------------------------------------- |
| `--ob-sys-color-border-subtle`          | `#141414 @ 7%`  | Divider inside one grouped object                     |
| `--ob-sys-color-border-default`         | `#141414 @ 10%` | Standard control outline or panel boundary            |
| `--ob-sys-color-border-strong`          | `#141414 @ 18%` | Field under the pointer, or a stronger boundary       |
| `--ob-sys-color-border-focus`           | `#0d6a7d`       | Keyboard focus, and a field that has the keys         |
| `--ob-sys-color-border-rail`            | `#141414 @ 7%`  | Between the rail and the Sidebar                      |
| `--ob-sys-color-surface-canvas`         | `#fcfcfc`       | Page and content background, and the shell's sheets   |
| `--ob-sys-color-surface-inactive`       | `#141414 @ 6%`  | Mask over the panes that a visual selection offers    |
| `--ob-sys-color-surface-raised`         | `#fcfcfc`       | Persistent panel above the canvas                     |
| `--ob-sys-color-surface-overlay`        | `#fcfcfc`       | Menu, popover, dialog, or temporary floating surface  |
| `--ob-sys-color-surface-subtle`         | `#f3f1ed`       | Quiet grouped card, or inset region                   |
| `--ob-sys-color-surface-ground`         | `#f3f1ed`       | The window's ground: rows of Tabs, between the sheets |
| `--ob-sys-color-surface-rail`           | `#f3f1ed`       | The rail                                              |
| `--ob-sys-color-surface-sidebar`        | `#f3f1ed`       | The Sidebar, with its part of the title row           |
| `--ob-sys-color-surface-current`        | `#fcfcfc`       | What is current on one of those three                 |
| `--ob-sys-color-surface-conversation`   | `#fcfcfc`       | The sheet a conversation lies on                      |
| `--ob-sys-color-surface-message`        | `#f3f1ed`       | The person's bubble on that sheet                     |
| `--ob-sys-color-surface-composer`       | `#fcfcfc`       | The box the person writes in, and a card in it        |
| `--ob-sys-color-surface-code`           | `#f3f1ed`       | Code, output and changed files on that sheet          |
| `--ob-sys-color-surface-hovered`        | `#141414 @ 8%`  | Hover feedback for a neutral interactive region       |
| `--ob-sys-color-surface-selected`       | `#141414 @ 11%` | Current or selected neutral region within a sheet     |
| `--ob-sys-color-surface-selected-hover` | `#141414 @ 14%` | Hover feedback for an already selected neutral region |

The selected surface sits one step above hover, and its hover one step above that, in every theme,
so a current row under the pointer still reads as current. Each is a wash of the ink, not a gray of
its own, so it shows alike on the ground, on a sheet and on an overlay: in a dark theme the overlay is
the lightest of the three, and a gray that shows on the ground vanishes on it.

On the window's ground, what is current is raised instead: a Sidebar row, a row's active Tab, and the
toggle of the File Bar's current view take `--ob-sys-color-surface-current` with
`--ob-sys-shadow-current`, and the pointer changes nothing on it. A list has one raised place, and so
does the rail: the tile of what the Sidebar lists. The rows of Tabs and the File Bar's row of toggles
share one, where the keys are: the active Tab of the row the keys act on, or the toggle of the
current view while the keys are in the File Bar. What is current in each other row lies flat: no
fill, an outline in `--ob-sys-color-border-default`, and the ink of what is not current beside it.

The window has one ground, `--ob-sys-color-surface-ground`, which every Tab row and the File Bar's
row of view toggles lie on, and what an Area shows stands on a sheet set into it: what its active
Tab shows, and the docked File Bar's active view alike, wherever the layout puts the File Bar. The
rail and the Sidebar have colors of their own, `--ob-sys-color-surface-rail` and
`--ob-sys-color-surface-sidebar`, which are the ground's unless the theme names others. Every sheet
is the same sheet: `--ob-comp-workbench-sheet-inset` from its Area's sides and foot, under the row,
with the same corners and shadow, so two sheets stand the same distance apart whatever they show.
Where the File Bar opens over the layout or fills the window, the ground it brings holds its row and
its view, with no sheet inside it. Regions on the ground have no line between them but one, the
hairline in `--ob-sys-color-border-rail` that parts the rail from the list it switches while that
list shows; under a theme whose two colors part them it does not show. The pointer's shape alone
marks a resize edge under the pointer and during a drag: its line shows only with keyboard focus.
Each shadow has one use: `--ob-sys-shadow-sheet` lifts a sheet off the ground,
`--ob-sys-shadow-current` what is current on the ground, with `--ob-sys-shadow-current-inset` where
a list's rows touch and the hairline must lie inside the row, over the Sidebar's color so that it is
the same line on every side, `--ob-sys-shadow-raised` other persistent raised content,
`--ob-sys-shadow-overlay` temporary overlays, and `--ob-sys-shadow-dialog` Dialogs.
The sheet and current shadows carry their own hairline, so their owner adds no border. A shadow does
not replace the correct surface or border role.

A conversation's sheet is `--ob-sys-color-surface-conversation`, under its Panel's title row too. On
that sheet the person's bubble takes `--ob-sys-color-surface-message`, the input box and a card in
it `--ob-sys-color-surface-composer`, and code, output and changed files
`--ob-sys-color-surface-code`. A theme sets each of the three apart from that sheet alone, so on
another surface, such as a card, a fill is `--ob-sys-color-surface-subtle`, which shows on a panel
and on what is raised.

Default Dialog and Alert Dialog containers use the shared `480px` width, constrained by the
viewport, and the dialog shadow instead of an outer outline. Their action footers remain on the same
surface and separate from content through spacing, not a divider or tinted boxed band. Fields and
controls retain their own boundaries and focus geometry.

A form Dialog admitted under [`dialogs-and-forms.md`](dialogs-and-forms.md) presents one title, a
supporting description only when it adds decision-relevant context, then labeled fields. A
placeholder is optional and never carries persistent instructions or replaces a visible label or
description. The footer places the cancel action before the primary submit action. `Escape` cancels
and restores focus, while `Enter` submits only when native form and input semantics make that
behavior unambiguous. A reviewed experience may show `Kbd` hints when they improve shortcut
discovery; do not add them solely because a footer exists. When a Dialog enters a temporary nested
task, such as adding an item to an existing collection, it does not render a second action footer.
The existing footer switches to the nested task's cancel and submit actions; `Escape` and `Enter`
operate on that innermost task first, then the original Dialog actions return. The visible close
control has a localized accessible name. Dialog implementations with the same structure reuse the
shared form and footer owner instead of repeating cancellation, validation, or submit logic.

## List rows, section headings, and labels

The lists of the File Bar's views share one row, one heading and one family of marks, and every
list that follows them does too, such as Git Graph's and Ports & Processes'.
`apps/web/src/virtual-tree` draws the row and `apps/web/src/view-section` the heading, so a list
built on them takes the numbers below from them and restates none.

| Part                 | Baseline                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| Row                  | `24px` high (`VIRTUAL_TREE_ROW_HEIGHT`), `body-sm`, primary text                                     |
| Row tile             | `space-2` in from the list's edges, `1px` short of the rows above and below, `radius-ui-sm`          |
| Level                | `space-2` a level; the first level starts at the tile's start                                        |
| Fold chevron         | `icon-xs` in the middle of a `22px` column, so a first-level name starts `30px` from the list's edge |
| Leading icon         | A row that cannot fold starts with its icon in the chevron's column: `16px`, `space-1-5` to the name |
| Secondary text       | `label-sm`, muted text, `space-1-5` after the name                                                   |
| Row end              | Tools, letters, counts and labels end `space-3` from the list's edge                                 |
| Row tool             | `control-2xs` tile, `space-0-5` apart, shown while the row is hovered or focused                     |
| Section heading      | `24px` high, `label-sm`, `--ob-sys-color-text-label`, no capitals; tools as `control-2xs` tiles      |
| Status letter        | `label-sm` in its state's color, in the middle of the last `18px` of the row                         |
| Count                | Pill at least `18px` wide, `radius-full`, selected surface, secondary text, `label-sm`               |
| Label                | Pill `18px` high, `radius-full`, a sixth of its color as the fill, primary text, `label-sm`          |
| Field, action button | As wide as the tiles, `control-sm` in height and type, with the radius its UI component owns         |
| Toggle in a field    | `control-xs` tile, `space-0-5` from the field's end and apart, selected surface while it is on       |

- **A row is a tile, never a band.** The pointer and the keys reach a row across the whole list,
  and what it shows of them stands on its tile: `--ob-sys-color-surface-hovered` under the pointer
  and as a drop target, `--ob-sys-color-surface-selected` when selected, its hover step when both,
  and the focus line inside the tile. Rows selected together read as a stack of tiles. What is
  raised stays in the File Bar's row of toggles, where it marks the current view while the keys are
  in the File Bar: a selection in a list is never raised.
- **One axis at the row's end.** The heading's last tool, a group's count and the rows' letters
  stand in the middle of the same `18px`, which end `space-3` from the list's edge. A row's tools
  never move its letter: they stand before it, or in the place of the count that follows it, which
  then shows again when they go.
- **A heading reads as a label.** Its chevron stands in the rows' chevron column and its title where
  first-level names start, so heading and rows share their left edges. A description after the
  title takes the muted text role. Its tools show while the pointer or focus is in the section.
- **Marks are quiet.** A letter, a count or a label is never louder than the name it stands beside:
  a state's color is as light as muted text, a count stands on the selected surface, and a label
  that names something, such as a branch or a tag, is tinted with
  `color-mix(in srgb, <its color role> 16%, transparent)` and shows that color on its icon alone.
  A label without a color of its own takes the selected surface. None is a block of saturated color.
- **A list draws one kind of line.** A `--ob-sys-color-border-subtle` hairline as wide as the tiles
  marks where a list goes on out of sight: along the top of a section below another, which scrolls
  on its own, and under a heading or sticky rows once rows have scrolled beneath them. Nothing else
  in a list is separated by a line, and a sash between two sections shows none.
- **A field or an action button in a list** stands in a row of its own, as wide as the tiles, with
  `space-1` above and below it; a field of one line and the button below it are the same height.
  Every field of a view takes that one form, whatever it filters. A field that a fold chevron
  stands before starts where first-level names start, with the chevron in the rows' chevron column,
  and a label above a field takes the heading's size in muted text.
- **A tool shows what its press does.** A tool that changes a list between two forms, such as a
  tree and a flat list, carries the picture and the name of the form its press gives. A tool that
  turns something on keeps its picture and its name, and stands on the selected surface while it
  is on.

A list keeps the same row, tile and marks on every surface, with its own distance from the edges of
that surface: on a sheet, as the docked File Bar's and a Panel's, on the ground the File Bar brings
where it opens over the layout or fills the window, and in a popup. What a list draws over its own
rows, its sticky rows and a row held by a drag, paints the color of the surface the list stands on,
so no row shows through it.

## Actions and status

The light baseline uses `#0d6a7d` for primary action and focus, and `#007041` mixed 90% with 10%
black in OKLab for success text and solid fills. The first is the default
[theme color](design-tokens.md#theme-color), which every theme and every person can replace.
Primary action, selected navigation, and success are different meanings even when a reference
interface makes them visually similar.

| Variable                                | Light baseline                           | Use when                                                      |
| --------------------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| `--ob-sys-color-action-primary`         | `#0d6a7d`                                | One primary action in the current context                     |
| `--ob-sys-color-action-primary-hover`   | `color-mix(in oklab, #0d6a7d 91%, #000)` | Primary action hover state                                    |
| `--ob-sys-color-action-primary-pressed` | `color-mix(in oklab, #0d6a7d 82%, #000)` | Primary action pressed state                                  |
| `--ob-sys-color-action-primary-text`    | `#fcfcfc`                                | Text and icon on the primary-action surface                   |
| `--ob-sys-color-status-success`         | `color-mix(in oklab, #007041 90%, #000)` | Successful result or a state whose meaning is explicitly good |

Outside a decision context, a persistent chrome action that announces a ready state, such as
Update, may take the primary action role under the
[shared rule](../INTERFACE-DESIGN.md#visual-roles-and-themes), at most one per surface.

A generic binary switch does not use success merely because it is on. It uses the selected or
component action role unless its enabled state explicitly communicates success. Warning, danger,
and info roles similarly communicate status and never serve as arbitrary accents.

## Localized layout

Every product composition must accommodate every locale required by
[`localization.md`](localization.md). Size containers from their content or use `min-height` when
translated text may wrap. A width or height derived from one English label is not a reusable
component measurement.

Do not shrink typography, remove required context, or truncate actions and instructions to make a
translation fit. Truncation is reserved for data such as a user-provided item name and must
preserve access to the full value. Keep text out of images and verify line breaking, keyboard
focus, zoom, and narrow layouts in both shipped locales.
