# @orchbee/design-tokens

Enumerable design decisions shared by Orchbee CSS interfaces.

Common GUI/TUI semantics and theme correspondence follow
[`docs/INTERFACE-DESIGN.md`](../../docs/INTERFACE-DESIGN.md). This package implements CSS tokens;
native terminal themes implement their own mapping of the common roles.

## Use

Import the CSS registry once through the application stylesheet or a compatibility layer:

```css
@import '@orchbee/design-tokens/tokens.css';

.panel {
	padding: var(--ob-ref-space-4);
	color: var(--ob-sys-color-text-primary);
	background: var(--ob-sys-color-surface-raised);
}
```

Products consume the CSS custom properties; the package has no root entry, and its [JavaScript entries](#theme-color) serve one color that a person chooses. [`src/design-token-names.generated.ts`](src/design-token-names.generated.ts) generates the internal `designTokenNames` and `responsiveBreakpoints` inventories from [`src/tokens.css`](src/tokens.css); package tests and repository style checks use them to reject stale output.

## Tailwind compatibility

The package also exports `@orchbee/design-tokens/tailwind-compat.css`. This generated, dormant asset enumerates all 419 public `@theme` variables from the installed Tailwind CSS 4.3.3 theme and maps them to Orchbee reference tokens. It is migration infrastructure, not a second authoring API, and `@orchbee/ui` does not import it today.

Consumers adopting the full compatibility layer must provide both the runtime token registry and the Tailwind build-time theme map:

```css
@import 'tailwindcss';
@import '@orchbee/design-tokens/tokens.css';
@import '@orchbee/design-tokens/tailwind-compat.css';
```

Tailwind's internal `--tw-*` utility state is intentionally outside the design-token inventory. Breakpoint and container mappings use checked literal values because CSS custom properties cannot appear in query conditions.

The runtime registry deliberately uses standard custom properties. Tailwind's `@theme` directive is a compile-time API that creates utilities and variants, so it belongs only in the Tailwind and shadcn compatibility boundary. Publishing `--ob-*` directly through `@theme` would create a second utility-class authoring API and would prevent system mappings from being scoped under selectors such as `[data-theme='dark']`.

## Themes

Reference tokens (`--ob-ref-*`) are stable visual scales. System tokens (`--ob-sys-*`) give those values interface meaning and change under explicit `[data-theme='light']` and `[data-theme='dark']` boundaries; `:root` supplies the light fallback. Components consume system color tokens so theme changes do not alter component CSS.

System colors enumerate surface, content, border, action, status, and interaction states. Every system color has explicit light and dark mappings. A named color theme adds `data-color-theme` beside `data-theme`; [`src/color-themes.generated.css`](src/color-themes.generated.css), imported by `tokens.css` and generated from [`crates/color-themes`](../../crates/color-themes/README.md#gui-files), overrides every system color for each named theme. The Orchbee pair has no generated block. Semantic typography tokens combine family, size, weight, and line height for body, label, heading, and code roles:

```css
.title {
	font: var(--ob-sys-typography-heading-md);
	color: var(--ob-sys-color-text-heading);
}
```

A tracked role registers `--ob-sys-typography-<role>-tracking` beside its composite token, in `em`; a component sets it on `letter-spacing` next to the role's `font` shorthand. The interface roles have no tracking.

The colors the native terminal themes share, the Light and Dark ordinary action, hover, press and Agent state colors, follow the language-neutral [shared theme colors](../../schemas/workbench/README.md#cross-client-parity-sources). A package test resolves the matching system colors and checks them against that file, so changing one of them updates the file and the native theme in the same change.

The sans and code stacks include explicit Chinese system-font fallbacks, avoiding serif browser defaults for Chinese glyphs. Display roles use semibold type with a compact 1.125 line-height at 48, 60 and 72 CSS pixels; application heading roles retain their existing scale.

Authored motion uses the semantic duration and easing tokens. The registry maps the fast, normal and slow semantic durations to instant when the user requests reduced motion.

CSS custom properties cannot be evaluated in media-query conditions. Use only the generated `responsiveBreakpoints` inventory values as literal `@media` or `@container` thresholds; the repository style check enforces that finite exception.

The `xs` breakpoint at 24rem distinguishes narrow phone layouts where display headings and primary actions need a more compact arrangement.

The authoring, naming, and component-token rules are defined in [`docs/frontend/design-tokens.md`](../../docs/frontend/design-tokens.md).

## Theme color

`@orchbee/design-tokens/accent-color` turns the [theme color](../../docs/frontend/design-tokens.md#theme-color)
a person chooses into the tokens that follow it: `accentColorTokens(color, theme)` returns the eleven of
`ACCENT_COLOR_TOKENS`, settled against the window colors of the theme they are set over, which
`@orchbee/terminal` carries for every shipped theme. `ACCENT_COLORS` lists the ready colors, and
`ACCENT_COLOR_WHEEL` is the face of a choice of any other. The application sets the tokens on its root and
on each part of the window that wears a theme's side, and the website on its drawn windows.

`@orchbee/design-tokens/color-math` holds the math under it, for the other rules that keep a color a person
chose readable: a color's channels, luminance and contrast, its Oklch lightness, chroma and hue, how far
two colors look apart, and the nearest color of a hue that passes a test. Neither entry reads the page,
and both are free of React.

## Development

```sh
pnpm --filter @orchbee/design-tokens build
pnpm --filter @orchbee/design-tokens typecheck
pnpm --filter @orchbee/design-tokens test
pnpm --filter @orchbee/design-tokens test:exports
pnpm generate:design-token-inventory
pnpm generate:tailwind-token-compat
```

Agent attention, working, idle, completed, failed and unread are separate roles. Attention and working use `--ob-sys-color-status-attention` and `--ob-sys-color-status-working`; idle, completed and failed use `--ob-sys-color-status-agent-idle`, `--ob-sys-color-status-agent-done` and `--ob-sys-color-status-agent-error`. Unread takes the [theme color](../../docs/frontend/design-tokens.md#theme-color) as `--ob-sys-color-status-unread`, independently of status. Unknown retains the secondary icon color. Consumers preserve these foregrounds on selected surfaces.

A saved machine's name is written in `--ob-comp-machine-color`, which the element sets inline to its machine's color: a preset's `--ob-sys-color-machine-<name>`, one of `cyan`, `teal`, `sky`, `blue`, `indigo`, `violet`, `purple`, `magenta`, `pink`, `brown`, `slate` and `grey`, or a custom `#rrggbb` as chosen. A named theme takes each preset from the theme crate's machine colors, as the TUI does; the Orchbee pair maps them to the reference scales at text contrast on chrome.

The registry owns the Agent palette below, which the TUI shares. Attention, completed and failed are a fixed traffic light: dark themes take the macOS window-control colors, and light themes take the same hues deepened until each glyph reaches 3:1 on a light theme's grounds, where the window-control colors read at 1.3–2.9:1. Every named theme of a polarity keeps that polarity's values, and the TUI's `agent-attention`, `agent-done` and `agent-error` glyph roles use them too. They color status glyphs only, never words; a state's word keeps the status text roles. The graphical Client's state sign draws Completed with a share of the Idle gray mixed into the palette's green, since it is the state a list shows most and the one that asks nothing of the person; the mix keeps the palette's 3:1, and the palette's other consumers, the TUI among them, draw its green as it is. Working is neutral and Idle gray, each adapted per theme: Idle is the quietest state, at about the muted text tier, so it never outweighs the states that ask for the person. Native Orchbee Dark projects the dark column. Working uses `--ob-sys-motion-duration-agent-breath` and `--ob-sys-motion-easing-agent-breath` for a two-second white-to-gray breathing solid circle; light themes use dark foreground for contrast. Attention alternates full and half intensity over `--ob-sys-motion-duration-agent-cycle` (one second). Both keep moving under reduced motion, so the Agent durations stay out of the reduced-motion overrides.

| State     | Light                     | Dark      |
| --------- | ------------------------- | --------- |
| Working   | `#383A42`                 | `#E5E5E5` |
| Attention | `#AD6F00`                 | `#FEBC2E` |
| Completed | `#009100`                 | `#28C840` |
| Failed    | `#E1423E`                 | `#FF5F57` |
| Idle      | `--ob-ref-color-gray-500` | `#585858` |

## Named theme maintenance

Set polarity and identity together, for example `data-theme="dark" data-color-theme="gruvbox-dark"`.
The Orchbee pair uses only `data-theme`; identity never replaces polarity. Reference scales and
component tokens stay stable. `pnpm generate:color-themes` regenerates this package's CSS and the
terminal package's palettes from the Rust authority. Its `client_files` integration check rejects
staleness; this package and `pnpm lint:styles` check full system-color coverage and fixed colors.
