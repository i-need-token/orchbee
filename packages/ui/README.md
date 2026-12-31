# @orchbee/ui

Orchbee's private package for reusable visual primitives, including shadcn/ui components backed by Base UI and the product-icon boundary.

## Scope

This package owns reusable visual primitives and their accessibility-preserving Base UI composition. It does not own themes, design tokens, sessions, agents, terminal panes, routing, remote state, or platform-specific effects.

## Use

Import the package stylesheet once at the application entry and consume components through the package API.

```tsx
import '@orchbee/ui/styles.css';
import { useState } from 'react';
import { Button, Dialog, DialogContent } from '@orchbee/ui/components';

export function Example() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button variant='outline' onClick={() => setOpen(true)}>
				New session
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>Create a session here.</DialogContent>
			</Dialog>
		</>
	);
}
```

The explicit `@orchbee/ui/components` entry exports consumed shadcn Base UI and Orchbee visual primitives, `@orchbee/ui/file-icon` exports [`FileIcon`](#file-icons), `@orchbee/ui/symbol-icon` exports [`SymbolIcon`](#symbol-icons), `@orchbee/ui/product-icon-drawings` holds the [product icons'](#product-icons) pictures as text, and `@orchbee/ui/styles.css` supplies the styles of the first two. These are the only public entries; the package has no root entry. Components retain the relied-on variants, `className` composition and Base UI props. New components and slots require an admitted use rather than speculative inventory.

Dropdown, context, and submenu surfaces use the shared `250px` menu width and shrink only when the available viewport is narrower. Product consumers keep the primitive default instead of assigning one-off menu widths. Their content, trigger, and interaction contract follows the repository [frontend menu standard](../../docs/frontend/menus.md).

Portaled floating content sits in `--ob-ref-layer-modal`, above a dialog or an overlay it opens from or over. A host keeps a band along the window's top edge, such as the strip a desktop window's own controls draw over, clear of menu, select and combobox popups with `PopupTopInsetProvider`: a popup that would reach into the band moves below it and scrolls within the height left. Portals open in the page's body; a host that draws a window among a page's own content, as the website's demo draws Desktop's, opens every tooltip, hover card, menu, select, combobox and dialog of that window in an element of its own with `PopupContainerProvider`, so they stay within its frame and keep its look.

A submenu trigger can also run a command of its own on a press, as a split button does: it drops its arrow with `disclosure={false}`, shows a mark that opens the submenu, and closes its whole menu after the command through `useMenuClose`.

A part of the window that has to put away what is open over it, as for a key of the person's that is for what lies beneath, wraps itself in `OpenPopupsProvider` with an `OpenPopups` of its own: every dropdown menu and popover opened from within counts there while it is open, and `closeAll` closes them, a submenu before its menu.

Default Dialog and Alert Dialog surfaces use the shared `480px` width, constrained by the viewport, and shadow without an outer outline. Their action footers share the content surface and rely on spacing instead of a divider or tinted footer band.

## Product icons

Product code consumes `ProductIcon` through the package API and uses its Orchbee-owned name allowlist. It must not import an icon vendor's stylesheet, class names, font characters, or asset paths. `ProductIcon` keeps every picture decorative so the owning control supplies the accessible name. `ProductIcon` and generated primitive icon defaults use the shared `14px` small-icon size; a non-default size is an explicit `ProductIcon` component variant rather than a consumer override. Fold chevrons in dense navigation rows use the `12px` disclosure variant. Leading Dropdown and Context icons use the `16px` menu-leading variant while trailing disclosure arrows remain `14px`.

The product allowlist is the `ProductIconName` union; every name is drawn from Orchbee's own picture in `src/product-icon/icons`, which the package stylesheet lists, and a name joins with its first product consumer. `github` and `x` alone are the marks of those brands, the paths of the same names in [Simple Icons](https://github.com/simple-icons/simple-icons) 16.38.0 (CC0 1.0), scaled onto the grid. Generated shadcn sources draw it as well, in place of the Lucide pictures upstream imports. See the repository [frontend styling standard](../../docs/frontend/styling.md).

`PRODUCT_ICON_DRAWINGS` of `@orchbee/ui/product-icon-drawings` holds every picture's SVG source by its name, for a page that writes them into its markup, as the website draws the product. An application draws `ProductIcon`, whose pictures the stylesheet carries once.

To add a name, add it to the union, draw `src/product-icon/icons/<name>.svg`, list the file under the name in the product-icon rules of `src/styles.css`, and add it to `src/product-icon-drawings/product-icon-drawings.ts`, which does not compile without it. The stylesheet uses the file as a mask in the text color, so it is black on transparent: a `16px` view box whose drawing keeps a margin of about `1.75`, a `1.5px` line with round caps and joins, and no fill except a tint, the same shape filled at 20% opacity, or a small solid mark. One hand draws the set, so a new picture takes its measures and its signs from the ones beside it. The tint marks the part of a layout a picture is about and the member of a pair that is on, as `pin` beside `pin-outline`. A second sheet behind an object means all of them (`copy`, `save-all`). A sign at an object's lower right means what happens to it (`new-file`, `go-to-file`). A commit is a ring of radius `1.75` whose lines end at its edge. Two commits in a column, joined by a line, are a branch's history (`git-branch`, `git-merge`, `git-rebase`). A line that turns back undoes: alone it is what was changed (`discard`), around a commit or out of one it is that commit (`git-reset`, `git-revert`). A cloud is the remote (`git-fetch`, `cloud-upload`), and an arrow that meets a bar is the transfer to or from it (`repo-pull`, `repo-push`).

## Symbol icons

`SymbolIcon` draws a symbol a person picks to stand for something of their own, as the icon of a Workspace or a Project. `SYMBOL_ICON_NAMES` lists the set in the order a chooser offers it: Lucide pictures under Orchbee's own names, which stay when Lucide renames or redraws one, drawn with the line of Orchbee's own icons. Like `ProductIcon` it is decorative; it fills the box its owner gives it and takes the color of the text around it. The set is content for a person to choose from, so a control's icon stays a `ProductIcon`, and a name joins the set as a choice worth offering, not for a control that needs a picture. It has an entry of its own for the reason `FileIcon` has one.

## File icons

`FileIcon` draws the icon that VS Code's default Seti file-icon theme gives a file's name and path: the same glyph, and Seti's colors through the `file-type` color roles, which named themes take from their Tab-group accents and text steps. Like `ProductIcon` it is decorative, so the owning row supplies the name. VS Code may also pick a language, and with it an icon, from a file's first line or an open editor; `FileIcon` reads only the name and path.

`FileIcon` has an entry of its own so that only the chunks that draw file icons carry its lookup table: an application's bundle keeps a module whole in one chunk, with every export that any chunk uses.

The font, the icon theme, and the file associations of VS Code's built-in languages are copies from one pinned VS Code commit under [`src/file-icon/upstream`](src/file-icon/upstream), with their [notice](src/file-icon/upstream/NOTICE). `pnpm --filter @orchbee/ui file-icons:generate` rebuilds the lookup table from them, and the package tests fail while the table is stale. Moving the pin replaces all three files from the new commit, regenerates the table, and recomputes the parity fixture, whose expectations come from VS Code's own icon resolution at the pinned commit, run outside the repository.

`holdDragCursor(document)` shows the `grabbing` pointer on every element of that document until its returned release runs; drag owners call it as a drag starts, and the package stylesheet's base layer applies it over any element's own cursor. While a drag is held, `refuseDragCursor(document, true)` shows `no-drop` instead over a place that will never take the drag, until it is called with `false` or the last hold ends.

The resizable component facade exports `ResizablePanelGroupHandle` for product adapters that need to constrain live layouts through the group imperative API.

## Refresh components

The package-level [`components.json`](components.json) pins the Base UI Nova style and directs the official CLI to `src/components/ui`.

Use the package's `component:add` script only for checked-in components or explicit names a consumer needs under the [experience-component rules](../../docs/frontend/experience-components.md). Do not import the entire registry; a Story alone does not establish product admission. Review CLI changes, preserve Orchbee adaptations and narrowed exports, and do not restore unused slots. Do not hand-write primitives available from shadcn.

The snapshot uses `@orchbee/foundation/react` where generated event callbacks need the repository's stable-identity and latest-render-value contract. Preserve that focused adaptation when refreshing the affected registry components unless upstream provides the same contract.

The snapshot also maps dropdown and context menu geometry to the shared Orchbee menu-width token, and a context submenu keeps its shadow beside a consumer's class as a dropdown submenu does. Menu, select and combobox positioners take their collision padding from `PopupTopInsetProvider`, every portal takes its container from `PopupContainerProvider`, dropdown and context submenu triggers take `disclosure`, dropdown and context menu roots give their rows `useMenuClose`, dropdown menus and popovers count in the `OpenPopupsProvider` around them, and an input group's addon leaves its input alone when a press lands in a menu one of its buttons opened. It also omits the upstream tooltip arrow so every shared Tooltip surface keeps the Orchbee visual contract, hands each tooltip trigger the provider's delay instead of installing Base UI's delay group, which opens a neighbor's tooltip at once, normalizes generated primitive icon defaults to `14px`, and gives menu, select and combobox popups the product's overlay shadow and Dialog and Alert Dialog surfaces its dialog shadow in place of Tailwind's. Preserve these focused adaptations when refreshing those primitives.

The primitives wear the product's look rather than upstream's, so a refresh is reviewed against it: the rules for [a place to type in and for keyboard focus](../../docs/frontend/visual-foundations.md#borders-and-surfaces), type from the `--ob-sys-typography-*` roles at regular weight, one corner and one height for each size across buttons, toggles, fields and triggers, a wash of `--ob-sys-color-surface-hovered` where upstream fills with `muted`, the window ground's own color, on which nothing shows, and Orchbee's own pictures. The base layer of [`src/styles.css`](src/styles.css) draws the focus line on every element, so a primitive only names another offset, and only a text field takes the line away. `text-field.ts` holds what `Input` and `Textarea` share, and `choice-trigger.ts` what the select and combobox triggers do. A departure peculiar to one primitive is marked `Orchbee adaptation` where it is made.

Generated Tailwind utilities remain part of the component source. [`src/styles.css`](src/styles.css) contains the Tailwind/shadcn imports, maps shadcn's compatibility variables to `@orchbee/design-tokens`, and owns the base layer required by those utilities, including the application-wide CSS-native scrollbar normalization and the interface's family for text that names no type role of its own. It does not define the Orchbee token vocabulary. The full workflow lives in [`docs/frontend/styling.md`](../../docs/frontend/styling.md).

The stylesheet also owns the explicit Tailwind `@source './components'` registration. Keep that registration when refreshing shadcn: source-built applications compile the stylesheet from outside the UI workspace, so automatic source discovery alone cannot guarantee that generated component utilities are emitted during development.

Tailwind CSS, the shadcn CLI stylesheet, and `tw-animate-css` are build-time dependencies. Rslib compiles them into the published `styles.css`; consumers do not need those tools at runtime.

## Development

```sh
pnpm --filter @orchbee/ui... build
pnpm --filter @orchbee/ui typecheck
pnpm --filter @orchbee/ui test
pnpm --filter @orchbee/ui test:exports
```

Browse every checked-in component through the repository Storybook:

```sh
pnpm storybook
```

UI Stories live in [`stories`](stories) and are consumed by `apps/storybook`. Storybook is development infrastructure and is not part of this package's public exports.
