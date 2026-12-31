# Frontend Tooltips

## Ownership and provider

Every runnable frontend installs one `TooltipProvider` from `@orchbee/ui` above its product interface. The shared provider owns hover timing; feature components compose `Tooltip`, `TooltipTrigger`, and `TooltipContent` without installing another provider.

The provider's default open delay is `700ms`, and every tooltip waits all of it: moving the pointer onto the next control starts the wait again, whether another tooltip is showing or has just closed, so sweeping across a toolbar or a list opens nothing. Do not repeat that value at individual triggers. A different delay requires a documented interaction requirement and a focused test; visual preference alone is not an exception. Isolated Stories and tests install their own provider when they do not inherit an application decorator.

A long virtualized list does not give each row a tooltip of its own, because a trigger in every drawn row makes drawing rows slower. The list owns one tooltip and opens it at the row's element through `TooltipContent`'s `anchor`: under the pointer once `useTooltipDelay()` has passed, restarting the wait on each new row, and at once when keyboard focus reaches the row.

## Admission

A tooltip is admitted in exactly three cases:

- An icon-only control names its action, followed by its shortcut where it has one.
- Text cut short by its container shows the rest of itself.
- A mark without words, such as the line across a limit's bar or the `+` behind an amount, says what it stands for, in place of a legend or a note that stays in sight. The words beside the mark hold what a person needs without it. The mark is no Tab stop: its accessible name says the same, and so does a tap.

Everything else stays without one: a tooltip that repeats visible text; one that adds secondary detail, such as a directory, branch, machine, count, or a state word beside text that already shows; and one on a row, a line, or another container rather than on a control. Information a row or chrome needs is shown in it or reached through its menu, never left to hover.

A list may instead show one hover card for all its rows, as the [sidebar](../../apps/web/docs/project-workspace.md#row-cards) and the [virtual tree](../../apps/web/docs/virtual-tree.md#row-hovers) do. A card holds secondary detail, which the row leaves out so that the list stays easy to scan; what a person must see to act stays on the row. A row with a card has no tooltip.

A link to a file, in a terminal or a conversation, shows [a card with what is in the file](../../apps/web/docs/workbench.md#links) 350 ms after the pointer came to rest on it, and the next such link at once. It has no tooltip either.

[Update's sign](../../apps/web/docs/workbench.md#updates-sign) shows a card with what the new version changes, whose words are too many for the window's chrome. The same is a page in Settings, for the keys and touch.

## Content contract

- Required instructions, state, validation, or error recovery remain visible without hover.
- Give every icon-only control an accessible name independently of its tooltip. Tooltip content does not replace `aria-label`, visible text, or another accessible naming relationship.
- Localize product-authored tooltip and accessibility text through `@orchbee/i18n`. Generic UI primitives receive consumer-provided text and never select product copy.
- When an action has a keyboard shortcut, show the localized action label followed by the platform-formatted shortcut using `Kbd` or `KbdGroup`. Do not place platform-specific glyphs inside translated messages.
- Keep tooltip text short and action-oriented. Do not put interactive controls, paragraphs, or product workflows inside a tooltip.
- Shared tooltip surfaces do not use a directional arrow. Placement and offset associate the surface with its trigger; consumers do not add an arrow locally.

## Interaction contract

- Pointer hover uses the shared `700ms` delay so incidental cursor movement does not create visual noise, and no tooltip opens at once because a neighbor just showed.
- Keyboard focus must reveal the same information and must not require pointer movement. Escape and focus departure close the tooltip according to the UI primitive's accessibility behavior. Focus that script leaves on a control only until something else can take it, as on a tab while its content loads, opens nothing.
- Touch users cannot depend on hover. A tooltip never carries information required to discover or complete an action.
- The trigger's hit target, disabled behavior, and focus indication remain owned by the underlying control. Do not add an invisible tooltip-only overlay that changes its interaction geometry.
- A trigger that needs an `id` takes it on `TooltipTrigger`, never on the element it renders: the primitive finds its trigger by that `id`, and one set on the rendered element replaces it, after which the tooltip opens for neither the pointer nor the keys.
- Place the tooltip where it does not cover the trigger or the immediate target of the action. Prefer the primitive's collision handling over viewport-specific coordinates.

## Verification

A tooltip change keeps these outcomes; [`TESTING.md`](../TESTING.md) decides the tests.

- A tooltip stays closed before the provider delay and opens after it, including when the pointer arrives from a control whose tooltip is open or just closed.
- Keyboard focus on the trigger exposes the same content and never traps focus.
- The content renders in every shipped locale, and shortcut glyph formatting stays outside message
  catalogs.
- The tooltip is placed unclipped and with readable contrast in the surfaces that consume it.
