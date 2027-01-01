# Color Themes

`orchbee-color-themes` is the single authority for Orchbee color themes: the theme file schema,
the shipped theme data, the palette-to-role resolver, and the gates every shipped theme passes.
The [Worker](../../apps/orchbee-worker/README.md#terminal-launch-palette) takes each terminal's
launch palette from the device's selected theme slots, the native Client's
[theme module](../../apps/orchbee/docs/native-themes.md) resolves its roles from the selected
theme at run time, and the GUI's [generated files](#gui-files) come from this crate.

It is admitted as one deliberately independent contract: the Worker, the native Client, and the
GUI generator are separate applications that must read one theme authority, and applications never
import each other's source.

The crate does not choose which theme a device shows, store preferences, quantize colors, compose
styles or modifiers, localize theme names, or change the fixed Agent glyph colors.

## Public boundary

| Item                               | Guarantee                                                                                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shipped()`                        | Every shipped theme, in the order the Clients list them, each structurally valid                                                                            |
| `orchbee(Polarity)`                | The Orchbee theme of that polarity, the default pair                                                                                                        |
| `select(Polarity, id)`             | The shipped theme `id` of that polarity; an unshipped or other-polarity id gives Orchbee                                                                    |
| `Theme`                            | Identity, declared polarity, `Canvas`, ANSI 0-15, the `Shell` and the `Conversation` grounds a theme names, and a port's `Source`; read-only                |
| `Theme::parse(&str)`               | Admits one [theme file](#theme-files), or a `ThemeFileError`; gates are not checked here                                                                    |
| `PaletteColor`                     | A correctable color: the shipped `value()` and, when corrected, the replaced `original()`                                                                   |
| `Roles::resolve(&Theme)`           | Every role in the [resolver table](#resolver), with floors on the painted surfaces and derived states in the gate table                                     |
| `Grounds::resolve(&Theme, &Roles)` | What each part of the GUI's window lies on, by the [table of grounds](#grounds); a `Fill` is one color, or a share of the body text over what lies below it |
| `SelectionAccents`                 | Selection-fill semantic accent, status, and Tab-group overrides under `Roles::selection`, plus `Roles::raise_on_selection`                                  |
| `TabGroups`                        | The resolved Tab-group accents, one field per shared group color                                                                                            |
| `MACHINE_COLORS`                   | The machine color presets: each record name and source color, in the order the Clients list them                                                            |
| `Rgb`                              | An 8-bit sRGB color; `u32::from` packs it as `0xRRGGBB`, `Display` writes `#rrggbb`                                                                         |

Theme files are embedded at build time and admitted on first use. An embedded file that fails to
parse panics; the gate test admits every embedded file, so a verified build cannot reach it.

## Theme files

`themes/<id>.toml` holds one theme; `src/catalog.rs` lists every shipped file. Unknown keys are
rejected, so a misspelled optional key fails instead of silently falling back to a derived color.

| Key                                                          | Contract                                                                                                                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `family`                                               | Kebab-case. `id` is unique among shipped themes; `family` pairs a light and a dark sibling                                                                                                      |
| `name`                                                       | The English name, a port's as its source writes it. Clients localize it by `id`                                                                                                                 |
| `polarity`                                                   | `light` or `dark`; the gate test confirms it                                                                                                                                                    |
| `[source]` `url`, `path`, `revision`, `license`, `copyright` | Present when a source supplies values: the `https` repository, the file that publishes the values, an immutable revision, the license identifier, and the copyright notice the license requires |
| `[canvas]`, `[ansi]`, `[shell]`, `[conversation]`            | The colors below, each `#rrggbb`. `[shell]` and `[conversation]` are optional                                                                                                                   |

A cursor, selection or ANSI color is instead `{ value, original }` when a gated correction replaced
`original`; the two must differ. "Floors" below are the contrasts that the [gates](#gates) ask of
text, links, an Agent's signs, and the focus line on that color.

| Color                                                                                                            | What it paints                                                                                                                                                          | When absent                                                    | What is checked                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `[canvas]` `background`                                                                                          | The terminal, the editor and the other panels                                                                                                                           | Required                                                       | OKLab lightness below 0.6 exactly when `dark`; floors                                              |
| `[canvas]` `foreground`                                                                                          | Body text in the terminal and the window. Quieter text, edges and quiet fills are steps of it                                                                           | Required                                                       | 4.5:1 and \|Lc\| 60 on the canvas                                                                  |
| `[canvas]` `cursor`, `cursor_text`                                                                               | The terminal's block cursor and the character under it                                                                                                                  | Required                                                       | The cursor 3:1 on the canvas                                                                       |
| `[canvas]` `selection_background`                                                                                | What is selected in the terminal and the editor                                                                                                                         | The canvas mixed 30% toward ANSI 4                             | ΔE 6 from the canvas                                                                               |
| `[canvas]` `selection_foreground`                                                                                | The text on it                                                                                                                                                          | The foreground                                                 | 4.5:1 on the selection                                                                             |
| `[ansi]` `black`, `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, `white`, and each with a `bright_` prefix | The terminal's sixteen colors. The window takes its statuses, Tab groups, code and Git states from 1 to 6 and 8                                                         | Required                                                       | Legible on the canvas, and told apart, red from green under color blindness too                    |
| `[shell]` `ground`                                                                                               | The window's ground, with the rows of Tabs, under the panels; the TUI's chrome                                                                                          | Required in `[shell]`. Without a shell, a step from the canvas | Floors                                                                                             |
| `[shell]` `raised`                                                                                               | What is raised: the current row of a list, the Tab in front, menus, dialogs, and fields                                                                                 | Required in `[shell]`. Without a shell, a step from the canvas | At least as light as the canvas, the ground, the rail, and the Sidebar; floors                     |
| `[shell]` `accent`                                                                                               | The theme color: what acts or is chosen                                                                                                                                 | Required in `[shell]`. Without a shell, ANSI 4                 | 3:1 as written on every ground                                                                     |
| `[shell]` `rail`                                                                                                 | The narrow bar at the window's edge                                                                                                                                     | The ground                                                     | Floors                                                                                             |
| `[shell]` `sidebar`                                                                                              | The list beside the rail, with its part of the window's title row                                                                                                       | The ground                                                     | Floors                                                                                             |
| `[shell]` `side`                                                                                                 | In place of `rail` and `sidebar`: the `id` of a theme that the two wear whole, inks, signs, and states included. What opens from them, such as a menu, keeps this theme | They wear this theme                                           | Beside neither `rail` nor `sidebar`; a shipped theme of the other polarity that has no side itself |
| `[conversation]` `background`                                                                                    | The sheet a conversation lies on, with its Panel's title row                                                                                                            | The canvas                                                     | Floors                                                                                             |
| `[conversation]` `message`                                                                                       | The bubble of what the person wrote                                                                                                                                     | The quiet fill                                                 | Floors                                                                                             |
| `[conversation]` `composer`                                                                                      | The box the person writes in                                                                                                                                            | The raised place                                               | Floors                                                                                             |
| `[conversation]` `code`                                                                                          | Code, output, and changed files inside an answer                                                                                                                        | The quiet fill                                                 | Floors                                                                                             |

The TUI has one chrome and draws no conversation, so it reads none of `rail`, `sidebar`, `side`, and
`[conversation]`.

A correction moves OKLCH lightness only, away from the canvas, keeping hue and reducing chroma only
to stay in the sRGB gamut, and stays within the correction budget below. A theme that needs more is
rejected rather than rewritten. `original` is the source's value or, for a slot the source does
not publish, such as the Orchbee cursor, the value Orchbee shipped before the correction.

To add a theme of Orchbee's own:

1. Write its file, with a first line that says what tells it apart. The resolver raises each ink it
   derives until it holds, so beside the ANSI colors a file can miss three things: an accent too faint
   on one of its grounds, a raised place darker than what it lies on, and a ground too close to middle
   gray for the fixed signs of an Agent's state, which a light one holds down to about `#dbdbdb` and a
   dark one up to about `#494949`. The rail and the Sidebar may be lighter or darker than the panels.
2. List it in `src/catalog.rs` at its place: the default pair, the schemes on a gray ground, those on a
   ground with a hue, and the ports. The GUI heads the three groups Neutral, Tinted, and Classics; a
   ground of less than 0.0075 OKLab chroma counts as gray.
3. Name it for the GUI in `@orchbee/i18n` and `color-theme-names.ts`, and for the TUI in
   `crates/tui/src/localization/settings.rs`.
4. Run `pnpm generate:color-themes`, then the [tests](#verification), whose failures name the role, the
   ground, the measured value, and the floor.

Every family with a `[source]` needs a [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)
entry naming the copyright holder, source, pinned revision, license, use, and the distributions that
carry it, with its license text, before its file ships. A license whose text must travel with the
values, such as Apache-2.0, keeps that text in `licenses/`.

## Shipped themes

Thirty-two themes are Orchbee's own, eighteen light and fourteen dark: the default pair and thirty
with a shell of their own, whose ground, panels, inks and ANSI colors share one hue. The neutral ones
differ in how light the rail, the list, the panels, and a conversation's parts are to one another,
which the first line of each file says. The Clients list the ports last, and the GUI calls them
classics.

| Hue                       | Light                                                                  | Dark                                                    |
| ------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------- |
| The default               | `orchbee-light` ("Paper")                                              | `orchbee-dark` ("Ink")                                  |
| Neutral                   | `snow`, `porcelain`, `silver`, `pebble`, `cloud`, `cement`, `overcast` | `onyx`, `graphite`, `coal`, `iron`, `charcoal`, `smoke` |
| Neutral, with a dark side | `harbor`, `piano`                                                      |                                                         |
| Brown                     | `linen`                                                                | `espresso`                                              |
| Green                     | `sage`                                                                 | `pine`                                                  |
| Teal                      | `mint`                                                                 | `fjord`                                                 |
| Blue gray                 | `mist`                                                                 | `slate`                                                 |
| Blue                      | `sky`                                                                  | `midnight`                                              |
| Violet                    | `lilac`                                                                | `plum`                                                  |
| Red                       | `blush`                                                                | `wine`                                                  |
| Apricot                   | `peach`                                                                |                                                         |

Values that a source supplies:

| Theme              | Values                                                                                   | Correction                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `orchbee-light`    | Orchbee canvas, cursor, and selection; VS Code terminal registry light ANSI              | Cursor `#57bef8` to `#2e9cd4`, 3:1                                                                                                |
| `orchbee-dark`     | Orchbee canvas, cursor, and selection; VS Code terminal registry dark ANSI (Dark Modern) | None                                                                                                                              |
| `gruvbox-dark`     | morhetz/gruvbox via the iTerm2-Color-Schemes Ghostty export                              | ANSI 1 `#cc241d` to `#d53026`, 3:1                                                                                                |
| `rose-pine`        | rose-pine/ghostty                                                                        | None                                                                                                                              |
| `catppuccin-mocha` | catppuccin/ghostty                                                                       | None                                                                                                                              |
| `flexoki-dark`     | kepano/flexoki via the iTerm2-Color-Schemes Ghostty export                               | None                                                                                                                              |
| `nightfox`         | EdenEast/nightfox.nvim via the iTerm2-Color-Schemes Ghostty export                       | None                                                                                                                              |
| `dracula`          | dracula/iterm via the iTerm2-Color-Schemes Ghostty export                                | None                                                                                                                              |
| `tokyo-night`      | folke/tokyonight.nvim Ghostty extra, Night style                                         | ANSI 8 `#414868` to `#434b6b`, 2:1                                                                                                |
| `tomorrow-night`   | chriskempson/tomorrow-theme via the iTerm2-Color-Schemes Ghostty export                  | ANSI 8 `#4c4c4c` to `#4f4f4f`, 2:1                                                                                                |
| `kanagawa-wave`    | rebelot/kanagawa.nvim Ghostty extra                                                      | None                                                                                                                              |
| `dayfox`           | EdenEast/nightfox.nvim via the iTerm2-Color-Schemes Ghostty export                       | None                                                                                                                              |
| `gruvbox-light`    | morhetz/gruvbox via the iTerm2-Color-Schemes Ghostty export                              | ANSI 2 `#98971a` to `#918f08`, 3 `#d79921` to `#b98000`, and 6 `#689d6a` to `#639765`, each 3:1                                   |
| `flexoki-light`    | kepano/flexoki via the iTerm2-Color-Schemes Ghostty export                               | ANSI 8 `#b7b5ac` to `#b6b5ac`, 2:1                                                                                                |
| `rose-pine-dawn`   | rose-pine/ghostty                                                                        | ANSI 3 `#ea9d34` to `#c67e00` and 6 `#d7827e` to `#ca7773`, each 3:1                                                              |
| `tango-light`      | Tango Desktop Project palette via the iTerm2-Color-Schemes Ghostty export                | ANSI 3 `#c4a000` to `#b39100`, 3:1; 10 `#7dd527` to `#75cc16`, 11 `#d6c329` to `#ccb812`, and 14 `#27d5d5` to `#0acbcc`, each 2:1 |

## Resolver

`Roles::resolve` derives every role from the declared polarity, the shell where a theme names one,
the canvas, and the shipped ANSI values. "The accent" below is the shell's, and ANSI 4 without one.
Mixes and lightness steps are in OKLab; a floor correction is the lightness-only correction above,
measured with WCAG 2 contrast on the painted surfaces below. "Shared surfaces" are canvas, chrome,
overlay, and each further ground the theme names, with the steps and fills over them. A proportion may
change only after the gate test passes again.

| Role                                                | Rule                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `surface-canvas`                                    | Theme background                                                                                                                                                                                                                                                                                                  |
| `surface-chrome`, `surface-strip`                   | The shell's ground. Without a shell, canvas lightness −0.025 on dark (+0.03 when canvas lightness is below 0.16, so near-black canvases lift), −0.02 on light                                                                                                                                                     |
| `surface-overlay`                                   | The shell's raised place. Without a shell, canvas lightness +0.045 on dark, +0.02 on light; the canvas itself when its lightness exceeds 0.98                                                                                                                                                                     |
| `surface-related`, `-hover`, `-current`, `-pressed` | Chrome mixed toward the foreground at 5, 8, 11, and 14%                                                                                                                                                                                                                                                           |
| `surface-action-primary`, `-hover`, `-pressed`      | `accent-action` itself, then mixed 12% and 24% toward the pole, white or black, that keeps `text-inverse` more contrast                                                                                                                                                                                           |
| `gui-action-primary`, `-text`                       | `accent-action` under `text-inverse`. With a shell, the accent at 3:1 on canvas, chrome and overlay, deepened by at most 0.1 OKLab lightness to carry white at 4.5:1; an accent that needs more carries the foreground on light and the ground on dark                                                            |
| `surface-action-secondary`, `-hover`, `-pressed`    | Chrome mixed toward the foreground at 8, 11, and 14% for rest, hover, and pressed                                                                                                                                                                                                                                 |
| `frame-guide`, `frame-divider`, `frame-unfocused`   | Chrome mixed toward the foreground at 10, 18, and 24%                                                                                                                                                                                                                                                             |
| `surface-field`                                     | Overlay mixed toward the foreground at 7% on dark, 5% on light                                                                                                                                                                                                                                                    |
| `surface-selection`                                 | Theme selection background; canvas mixed 30% toward ANSI 4 when absent                                                                                                                                                                                                                                            |
| `surface-inactive`                                  | `surface-canvas`                                                                                                                                                                                                                                                                                                  |
| `text-primary`                                      | Theme foreground, raised to 4.5:1 and at least secondary contrast on every shared surface                                                                                                                                                                                                                         |
| `text-secondary`                                    | Foreground mixed 28% toward chrome (with a shell, 23% on light and 15% on dark), raised to at least 4.5:1 on every shared surface                                                                                                                                                                                 |
| `text-muted`                                        | The step from secondary toward chrome closest to chrome that still holds 4.5:1 across canvas, chrome, overlay, each named ground, their 5% subtle overlays, and what is current on the window's ground; with a shell, the foreground mixed 38.5% toward chrome on light and 36% on dark, raised to the same floor |
| `text-disabled`                                     | `text-muted` mixed 45% toward chrome; unavailable content is exempt from the floors                                                                                                                                                                                                                               |
| `text-inverse`                                      | Canvas, lightness-corrected to 4.5:1 on `accent-action`                                                                                                                                                                                                                                                           |
| `text-selection`                                    | Theme selection foreground; the foreground when absent                                                                                                                                                                                                                                                            |
| `accent-action`, `accent-focus`, `frame-focused`    | The accent, raised to at least 3:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills                                                                                                                                                                                      |
| `accent-link`                                       | The accent, raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills                                                                                                                                                                                    |
| `status-success`, `-warning`, `-error`, `-info`     | ANSI 2, 3, 1, and 6, each raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and their status tint fills (10/15% light, 15/20% dark)                                                                                                                                    |
| `accent-destructive`                                | ANSI 1, raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills; a separate role from `status-error`                                                                                                                                                   |
| `status-unread`                                     | `accent-action`                                                                                                                                                                                                                                                                                                   |
| `status-pending`, `status-working`, `status-idle`   | Secondary for pending/working; muted raised to 3:1 on shared surfaces for the idle glyph                                                                                                                                                                                                                          |
| `agent-attention`, `agent-done`, `agent-error`      | Fixed per polarity: `#febc2e`, `#28c840`, and `#ff5f57` on dark themes; `#ad6f00`, `#009100`, and `#e1423e` on light themes                                                                                                                                                                                       |
| `selection` (`SelectionAccents`)                    | OKLab/OKLCH lightness-corrected selection overrides on `surface-selection`: action/focus/unread at 3:1; destructive/link/statuses, `tab-groups`, and `machines` at 4.5:1                                                                                                                                          |
| Tab groups blue, cyan, green, grey, red, yellow     | ANSI 4, 6, 2, 8, 1, and 3, each raised to at least 4.5:1 on every shared surface                                                                                                                                                                                                                                  |
| Tab groups orange, pink, purple                     | ANSI 1 mixed 50% toward ANSI 3, ANSI 5 mixed 30% toward ANSI 1, and ANSI 5 mixed 50% toward ANSI 4, each raised to 4.5:1 on every shared surface                                                                                                                                                                  |
| `machines` (`MACHINE_COLORS`)                       | Each preset's source color raised to at least 4.5:1 on every shared surface                                                                                                                                                                                                                                       |

### Grounds

`Grounds::resolve` gives each part of the GUI's window what it lies on. `tokens.css` maps the default
pair by hand to the same rules. Two colors of less than 1.05:1 read as one.

| Ground            | GUI token                              | Rule                                                                                                                                                                                 |
| ----------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ground`          | `surface-ground`                       | The shell's ground. Without a shell, 5% of the text over chrome                                                                                                                      |
| `rail`, `sidebar` | `surface-rail`, `surface-sidebar`      | As named, else the ground                                                                                                                                                            |
| `current`         | `surface-current`                      | The raised place. Where that reads as one with the ground, the rail, or the Sidebar, 11% of the text over the Sidebar on light and 10% on dark                                       |
| `subtle`          | `surface-subtle`                       | The quiet fill inside a panel, a card, or a menu: the shell's ground while it is 1.05:1 to 1.3:1 from both the canvas and the raised place, else 5% of the text over what lies below |
| `conversation`    | `surface-conversation`                 | As named, else the canvas                                                                                                                                                            |
| `message`, `code` | `surface-message`, `surface-code`      | As named, else `subtle`                                                                                                                                                              |
| `composer`        | `surface-composer`                     | As named, else the raised place                                                                                                                                                      |
| `rail_apart`      | `border-rail`                          | No line between a rail and a Sidebar that do not read as one, else `border-subtle`                                                                                                   |
| `flat`            | `border-subtle`, `-default`, `-strong` | On a light ground that reads as one with the canvas, 10, 14, and 18% of the text in place of 7, 10, and 18%, since the edges alone part the panels                                   |

## Gates

Every shipped theme passes every gate. A failure within 5% of its threshold is reported as
borderline and still fails. Contrast is WCAG 2, `Lc` is APCA 0.0.98G-4g, ΔE is CIEDE2000, and
color-vision deficiency is Machado 2009 at severity 1.0.

| Gate                    | Threshold                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| License                 | A theme with a source: `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `public-domain`. A theme without one names a shell                                                                                                                                                                                                                                                           |
| Polarity                | Canvas OKLab lightness below 0.6 exactly when the theme declares `dark`                                                                                                                                                                                                                                                                                                                            |
| Shell                   | The raised place at least as light as the canvas, the ground, the rail, and the Sidebar; the accent as written at least 3:1 on every ground; a `side` that ships, has the other polarity, and names no side itself                                                                                                                                                                                 |
| Grounds                 | On every [ground](#grounds) of the window and on the canvas and the raised place: primary, secondary, and muted text and links at least 4.5:1, focus at least 3:1                                                                                                                                                                                                                                  |
| Body text               | Foreground on canvas at least 4.5:1 and \|Lc\| at least 60                                                                                                                                                                                                                                                                                                                                         |
| Selection text          | Selection foreground on the resolved selection at least 4.5:1                                                                                                                                                                                                                                                                                                                                      |
| Selection visible       | Resolved selection at least ΔE 6 from canvas                                                                                                                                                                                                                                                                                                                                                       |
| Cursor                  | At least 3:1 on canvas                                                                                                                                                                                                                                                                                                                                                                             |
| ANSI legibility         | ANSI 1–6 at least 3:1 and 8–14 at least 2:1 on canvas; on dark, 7 at least 3:1 and 15 at least 2:1                                                                                                                                                                                                                                                                                                 |
| Correction budget       | Each correction at most ΔE 10 from its original; at most ΔE 20 in total                                                                                                                                                                                                                                                                                                                            |
| Collisions              | Within each of ANSI 1–6 and 9–14, every pair at least ΔE 10                                                                                                                                                                                                                                                                                                                                        |
| Red and green under CVD | ANSI 1 against 2, and 9 against 10, at least ΔE 5 under deuteranopia and protanopia                                                                                                                                                                                                                                                                                                                |
| Agent glyphs            | Each glyph is its polarity's fixed value, at least 3:1 on every ground and at least 2.5:1 on the TUI's current row                                                                                                                                                                                                                                                                                 |
| Resolved floors         | Text and semantic text accents 4.5:1; action/focus/frame/unread and idle glyphs 3:1 across canvas, chrome, overlay, each named ground, field, related, hover, current, pressed, GUI sRGB alpha states (5/6/8/11/14%), stacked subtle+interaction fills, and status tint fills.                                                                                                                     |
| Quiet text              | Muted 4.5:1 on canvas, chrome, overlay, each named ground, and their 5% subtle overlays; controls promote it to secondary on fills, so it is not independently gated on those fills. Disabled content remains exempt.                                                                                                                                                                              |
| Text hierarchy          | Primary contrast at least secondary on every shared surface and GUI derived state; keeps supporting text from overtaking body text.                                                                                                                                                                                                                                                                |
| Selected text & hues    | Selection foreground 4.5:1 on selection; ordinary selected labels (and `status-pending`) pair with it, while `Roles::selection` holds action/focus/unread at 3:1 and destructive/link/statuses and Tab groups at 4.5:1 on `surface-selection`.                                                                                                                                                     |
| GUI derived states      | Every generated client theme clears all primary-action fill/text pairs, the fill at least 3:1 on the resting surfaces (2:1 for the hover and press of a theme with a shell, whose label carries the control), link/status hover/pressed foregrounds over base and alpha fills, subtle-over-base stacked states, inverse badge/tooltip surfaces, and `WorkspaceAgentStatusLine` identity opacities. |
| Copy-mode cursor        | Inverse text 4.5:1 on focus; the glyph carries readable text rather than only a non-text focus mark.                                                                                                                                                                                                                                                                                               |

ANSI 0 is exempt on dark canvases; ANSI 0, 7, and 15 are exempt on light canvases, because light
palettes disagree on which end of the gray axis they invert. The Agent glyphs' hues never change for
contrast, so a theme's grounds have to let them be made out. The TUI's current row is a further step of
the text over its chrome, on which the default light theme's own glyphs reach 2.95:1, so its floor is
lower.

## GUI files

The GUI cannot run Rust, so `tests/client_files.rs` generates two tracked files from the shipped
themes and fails when either is stale:

| File                                                                                                                                 | Content                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`packages/design-tokens/src/color-themes.generated.css`](../../packages/design-tokens/src/color-themes.generated.css)               | One `[data-theme='<polarity>'][data-color-theme='<id>']` block per named theme, overriding every system color token. The Orchbee pair has no block                                                                                                                             |
| [`packages/terminal/src/color-themes/color-themes.generated.ts`](../../packages/terminal/src/color-themes/color-themes.generated.ts) | Every shipped theme's id, family, polarity, canvas, cursor, resolved selection, and ANSI 0-15 for `@orchbee/terminal`, the group it is listed in, the theme its side wears, and what the GUI paints under it: ground, panels, raised place, each further ground, and body text |

A block takes surfaces, text, frames, accents, and statuses from the resolver: canvas, chrome as
`surface-raised`, overlay, the [grounds](#grounds), the text steps, the frame steps as borders, `accent-action` and
`accent-link`, the four status roles, a diff's lines in vivid tints of success and danger that the syntax colors stay
readable on, the machine colors, the Tab-group accents as the syntax colors and as the
Git state colors, which take VS Code's hue for each state and the comment grey for an ignored path, and give a
count of added or removed lines its state's accent, as the
source control graph's lanes, which take the accents nearest to VS Code's, and the
file-type colors, which give Seti's hues the Tab-group accents and its white and greys the text steps they stand
for. States follow the hand-authored mapping's proportions,
shifting text, link, and status foregrounds toward white on dark themes and black on light themes,
and shifting primary-action fill states away from `text-inverse`. The brand honey, the scrims, the overlay
scrollbar thumb, and every Agent status glyph color keep their polarity's hand-authored reference; `pnpm lint:styles` checks
that each block declares exactly its polarity's system colors and keeps those fixed values.

A theme with a shell is laid out as the hand-authored pair is: the canvas as `surface-raised`, borders
as washes of the ink, `gui-action-primary` for the primary action, and that pair's proportions for its
hover and press. A person's own theme color replaces the accent's tokens in the window at run time, by
[the GUI's rule](../../docs/frontend/design-tokens.md#theme-color), and never reaches these files.

A block works on any element, so a theme's `side` is that theme's own block on the rail and on the
Sidebar. A dark side in a light window is what the GUI supports: in a light side of a dark window, the
`dark:` utilities of shadcn's parts would still match the window around it.

Regenerate after changing a theme file or the generator, and review an unshipped theme file
without adding it:

```sh
pnpm generate:color-themes
pnpm generate:color-themes --out-dir <directory> --theme <file.toml>
```

## Verification

`tests/gates.rs` evaluates every shipped theme against the gates; it asserts rules, never a
theme's values, so adding, removing, or retuning a theme never edits test expectations.
`tests/colorimetry.rs` implements the gate color science independently of the resolver and checks
it against published WCAG, APCA, CIEDE2000, Machado, and OKLab reference values.
`src/theme/tests.rs` checks that malformed theme files are rejected. `tests/client_files.rs` fails
when a generated GUI file is stale; verification selects this crate when either file changes. Run
from the repository root:

```sh
cargo test -p orchbee-color-themes --all-targets --locked
cargo clippy -p orchbee-color-themes --all-targets --all-features --locked -- -D warnings
```

The Step 3b resolver keeps foreground lightness corrections only: surface fills and upstream ANSI
values stay unchanged. Lightness correction may switch direction when the original direction cannot
reach its floor (notably inverse text on Rose Pine Dawn focus). Semantic hues and Tab-group accents
on `surface-selection` use OKLab/OKLCH lightness adjustment in `Roles::selection`, keeping
`accent-destructive` on `surface-selection` without a separate box. Orchbee GUI blocks are still
omitted; `packages/design-tokens` tests cover the hand-authored GUI derived states directly.

## Catalog maintenance

The catalog ships 46 themes: thirty-two of Orchbee's own and fourteen ports (nine dark, five light).
Corrected palettes retain the upstream name and record original and shipped values. Each ported
family needs a [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) entry naming copyright, pinned
source, license, use/modification and the distributions that carry it, with its license text;
ports identify the upstream family and compilation.
Apache-2.0 license text stays under `licenses/`. A recognizable name is not license evidence.

Imported/user-authored themes and a render-time minimum-contrast filter are outside the current
contract. ANSI 16–255 stay the standard extended palette. A port names no shell: its source publishes
terminal colors, and a ground of ours under its name would not be its own. Historical rankings and
scoring proxies are not admission rules; executable gates own verification.

The GUI Orchbee pair keeps its hand-authored mapping without generated CSS blocks. Named themes tint
GUI chrome as well as terminal canvas, and `tests/gates.rs` gates both the shared role matrix and the
GUI derived alpha, stacked subtle, and status-fill states.
