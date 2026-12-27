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

| Item                     | Guarantee                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `shipped()`              | Every shipped theme, in a stable order, each structurally valid                                                            |
| `orchbee(Polarity)`      | The Orchbee theme of that polarity, the default pair                                                                       |
| `select(Polarity, id)`   | The shipped theme `id` of that polarity; an unshipped or other-polarity id gives Orchbee                                   |
| `Theme`                  | Identity, declared polarity, `Canvas`, ANSI 0-15, the `Shell` of a theme that names one, and a port's `Source`; read-only  |
| `Theme::parse(&str)`     | Admits one [theme file](#theme-files), or a `ThemeFileError`; gates are not checked here                                   |
| `PaletteColor`           | A correctable color: the shipped `value()` and, when corrected, the replaced `original()`                                  |
| `Roles::resolve(&Theme)` | Every role in the [resolver table](#resolver), with floors on the painted surfaces and derived states in the gate table    |
| `SelectionAccents`       | Selection-fill semantic accent, status, and Tab-group overrides under `Roles::selection`, plus `Roles::raise_on_selection` |
| `TabGroups`              | The resolved Tab-group accents, one field per shared group color                                                           |
| `MACHINE_COLORS`         | The machine color presets: each record name and source color, in the order the Clients list them                           |
| `Rgb`                    | An 8-bit sRGB color; `u32::from` packs it as `0xRRGGBB`, `Display` writes `#rrggbb`                                        |

Theme files are embedded at build time and admitted on first use. An embedded file that fails to
parse panics; the gate test admits every embedded file, so a verified build cannot reach it.

## Theme files

`themes/<id>.toml` holds one theme; `src/catalog.rs` lists every shipped file. Unknown keys are
rejected, so a misspelled optional key fails instead of silently falling back to a derived color.

| Key                                                                                | Contract                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `family`                                                                     | Kebab-case. `id` is unique among shipped themes; `family` pairs a light and a dark sibling                                                                                                                                                           |
| `name`                                                                             | The English name, a port's as its source writes it. Clients localize it by `id`                                                                                                                                                                      |
| `polarity`                                                                         | `light` or `dark`; the gate test confirms it                                                                                                                                                                                                         |
| `[source]` `url`, `path`, `revision`, `license`, `copyright`                       | Present when a source supplies values: the `https` repository, the file that publishes the values, an immutable revision, the license identifier, and the copyright notice the license requires                                                      |
| `[shell]` `ground`, `raised`, `accent`                                             | Optional, `#rrggbb`, all three together: what the GUI's panels lie on, the raised place (a list's current row, menus and dialogs), and the theme color. Without them the resolver steps the first two from the canvas and takes ANSI 4 for the third |
| `[canvas]` `background`, `foreground`, `cursor_text`                               | `#rrggbb`                                                                                                                                                                                                                                            |
| `[canvas]` `cursor`, `selection_background`, `selection_foreground`; `[ansi]` 0-15 | Correctable: `#rrggbb`, or `{ value, original }` when a gated correction replaced `original`. The two values must differ                                                                                                                             |
| `[canvas]` `selection_background`, `selection_foreground`                          | Optional. Absent selection background is derived by the resolver; absent selection foreground is the foreground                                                                                                                                      |
| `[ansi]`                                                                           | `black`, `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, `white`, then the same eight with a `bright_` prefix                                                                                                                                   |

A correction moves OKLCH lightness only, away from the canvas, keeping hue and reducing chroma only
to stay in the sRGB gamut, and stays within the correction budget below. A theme that needs more is
rejected rather than rewritten. `original` is the source's value or, for a slot the source does
not publish, such as the Orchbee cursor, the value Orchbee shipped before the correction.

Every family with a `[source]` needs a [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)
entry naming the copyright holder, source, pinned revision, license, use, and the distributions that
carry it, with its license text, before its file ships. A license whose text must travel with the
values, such as Apache-2.0, keeps that text in `licenses/`.

## Shipped themes

Twenty themes are Orchbee's own, ten of each polarity: the default pair and eighteen with a shell of
their own, whose ground, panels, inks and ANSI colors share one hue. The Clients list them first and
the ports after them, which the GUI calls classics.

| Hue            | Light                     | Dark                   |
| -------------- | ------------------------- | ---------------------- |
| The default    | `orchbee-light` ("Paper") | `orchbee-dark` ("Ink") |
| Almost neutral | `snow`                    | `onyx`                 |
| Brown          | `linen`                   | `espresso`             |
| Green          | `sage`                    | `pine`                 |
| Teal           | `mint`                    | `fjord`                |
| Blue gray      | `mist`                    | `slate`                |
| Blue           | `sky`                     | `midnight`             |
| Violet         | `lilac`                   | `plum`                 |
| Red            | `blush`                   | `wine`                 |
| Apricot        | `peach`                   |                        |
| Neutral gray   |                           | `graphite`             |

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
measured with WCAG 2 contrast on the painted surfaces below. A proportion may change only after the
gate test passes again.

| Role                                                | Rule                                                                                                                                                                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `surface-canvas`                                    | Theme background                                                                                                                                                                                                                                       |
| `surface-chrome`, `surface-strip`                   | The shell's ground. Without a shell, canvas lightness −0.025 on dark (+0.03 when canvas lightness is below 0.16, so near-black canvases lift), −0.02 on light                                                                                          |
| `surface-overlay`                                   | The shell's raised place. Without a shell, canvas lightness +0.045 on dark, +0.02 on light; the canvas itself when its lightness exceeds 0.98                                                                                                          |
| `surface-related`, `-hover`, `-current`, `-pressed` | Chrome mixed toward the foreground at 5, 8, 11, and 14%                                                                                                                                                                                                |
| `surface-action-primary`, `-hover`, `-pressed`      | `accent-action` itself, then mixed 12% and 24% toward the pole, white or black, that keeps `text-inverse` more contrast                                                                                                                                |
| `gui-action-primary`, `-text`                       | `accent-action` under `text-inverse`. With a shell, the accent at 3:1 on canvas, chrome and overlay, deepened by at most 0.1 OKLab lightness to carry white at 4.5:1; an accent that needs more carries the foreground on light and the ground on dark |
| `surface-action-secondary`, `-hover`, `-pressed`    | Chrome mixed toward the foreground at 8, 11, and 14% for rest, hover, and pressed                                                                                                                                                                      |
| `frame-guide`, `frame-divider`, `frame-unfocused`   | Chrome mixed toward the foreground at 10, 18, and 24%                                                                                                                                                                                                  |
| `surface-field`                                     | Overlay mixed toward the foreground at 7% on dark, 5% on light                                                                                                                                                                                         |
| `surface-selection`                                 | Theme selection background; canvas mixed 30% toward ANSI 4 when absent                                                                                                                                                                                 |
| `surface-inactive`                                  | `surface-canvas`                                                                                                                                                                                                                                       |
| `text-primary`                                      | Theme foreground, raised to 4.5:1 and at least secondary contrast on every shared surface                                                                                                                                                              |
| `text-secondary`                                    | Foreground mixed 28% toward chrome (with a shell, 23% on light and 15% on dark), raised to at least 4.5:1 on every shared surface                                                                                                                      |
| `text-muted`                                        | The step from secondary toward chrome closest to chrome that still holds 4.5:1 across canvas, chrome, overlay, and 5% subtle overlays; with a shell, the foreground mixed 38.5% toward chrome on light and 36% on dark, raised to the same floor       |
| `text-disabled`                                     | `text-muted` mixed 45% toward chrome; unavailable content is exempt from the floors                                                                                                                                                                    |
| `text-inverse`                                      | Canvas, lightness-corrected to 4.5:1 on `accent-action`                                                                                                                                                                                                |
| `text-selection`                                    | Theme selection foreground; the foreground when absent                                                                                                                                                                                                 |
| `accent-action`, `accent-focus`, `frame-focused`    | The accent, raised to at least 3:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills                                                                                                                           |
| `accent-link`                                       | The accent, raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills                                                                                                                         |
| `status-success`, `-warning`, `-error`, `-info`     | ANSI 2, 3, 1, and 6, each raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and their status tint fills (10/15% light, 15/20% dark)                                                                         |
| `accent-destructive`                                | ANSI 1, raised to at least 4.5:1 on shared surfaces, GUI sRGB alpha states, stacked subtle overlays, and status tint fills; a separate role from `status-error`                                                                                        |
| `status-unread`                                     | `accent-action`                                                                                                                                                                                                                                        |
| `status-pending`, `status-working`, `status-idle`   | Secondary for pending/working; muted raised to 3:1 on shared surfaces for the idle glyph                                                                                                                                                               |
| `agent-attention`, `agent-done`, `agent-error`      | Fixed per polarity: `#febc2e`, `#28c840`, and `#ff5f57` on dark themes; `#ad6f00`, `#009100`, and `#e1423e` on light themes                                                                                                                            |
| `selection` (`SelectionAccents`)                    | OKLab/OKLCH lightness-corrected selection overrides on `surface-selection`: action/focus/unread at 3:1; destructive/link/statuses, `tab-groups`, and `machines` at 4.5:1                                                                               |
| Tab groups blue, cyan, green, grey, red, yellow     | ANSI 4, 6, 2, 8, 1, and 3, each raised to at least 4.5:1 on every shared surface                                                                                                                                                                       |
| Tab groups orange, pink, purple                     | ANSI 1 mixed 50% toward ANSI 3, ANSI 5 mixed 30% toward ANSI 1, and ANSI 5 mixed 50% toward ANSI 4, each raised to 4.5:1 on every shared surface                                                                                                       |
| `machines` (`MACHINE_COLORS`)                       | Each preset's source color raised to at least 4.5:1 on every shared surface                                                                                                                                                                            |

## Gates

Every shipped theme passes every gate. A failure within 5% of its threshold is reported as
borderline and still fails. Contrast is WCAG 2, `Lc` is APCA 0.0.98G-4g, ΔE is CIEDE2000, and
color-vision deficiency is Machado 2009 at severity 1.0.

| Gate                    | Threshold                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| License                 | A theme with a source: `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `public-domain`. A theme without one names a shell                                                                                                                                                                                                                                                           |
| Polarity                | Canvas OKLab lightness below 0.6 exactly when the theme declares `dark`                                                                                                                                                                                                                                                                                                                            |
| Shell                   | Canvas at least as light as the ground and the raised place at least as light as the canvas; the accent as written at least 3:1 on all three                                                                                                                                                                                                                                                       |
| Body text               | Foreground on canvas at least 4.5:1 and \|Lc\| at least 60                                                                                                                                                                                                                                                                                                                                         |
| Selection text          | Selection foreground on the resolved selection at least 4.5:1                                                                                                                                                                                                                                                                                                                                      |
| Selection visible       | Resolved selection at least ΔE 6 from canvas                                                                                                                                                                                                                                                                                                                                                       |
| Cursor                  | At least 3:1 on canvas                                                                                                                                                                                                                                                                                                                                                                             |
| ANSI legibility         | ANSI 1–6 at least 3:1 and 8–14 at least 2:1 on canvas; on dark, 7 at least 3:1 and 15 at least 2:1                                                                                                                                                                                                                                                                                                 |
| Correction budget       | Each correction at most ΔE 10 from its original; at most ΔE 20 in total                                                                                                                                                                                                                                                                                                                            |
| Collisions              | Within each of ANSI 1–6 and 9–14, every pair at least ΔE 10                                                                                                                                                                                                                                                                                                                                        |
| Red and green under CVD | ANSI 1 against 2, and 9 against 10, at least ΔE 5 under deuteranopia and protanopia                                                                                                                                                                                                                                                                                                                |
| Agent glyphs            | Each glyph is its polarity's fixed value and, on canvas, chrome, and current, at least 0.9× its contrast in Orchbee Light                                                                                                                                                                                                                                                                          |
| Resolved floors         | Text and semantic text accents 4.5:1; action/focus/frame/unread and idle glyphs 3:1 across canvas, chrome, overlay, field, related, hover, current, pressed, GUI sRGB alpha states (5/6/8/11/14%), stacked subtle+interaction fills, and status tint fills.                                                                                                                                        |
| Quiet text              | Muted 4.5:1 on canvas, chrome, overlay, and their 5% subtle overlays; controls promote it to secondary on fills, so it is not independently gated on those fills. Disabled content remains exempt.                                                                                                                                                                                                 |
| Text hierarchy          | Primary contrast at least secondary on every shared surface and GUI derived state; keeps supporting text from overtaking body text.                                                                                                                                                                                                                                                                |
| Selected text & hues    | Selection foreground 4.5:1 on selection; ordinary selected labels (and `status-pending`) pair with it, while `Roles::selection` holds action/focus/unread at 3:1 and destructive/link/statuses and Tab groups at 4.5:1 on `surface-selection`.                                                                                                                                                     |
| GUI derived states      | Every generated client theme clears all primary-action fill/text pairs, the fill at least 3:1 on the resting surfaces (2:1 for the hover and press of a theme with a shell, whose label carries the control), link/status hover/pressed foregrounds over base and alpha fills, subtle-over-base stacked states, inverse badge/tooltip surfaces, and `WorkspaceAgentStatusLine` identity opacities. |
| Copy-mode cursor        | Inverse text 4.5:1 on focus; the glyph carries readable text rather than only a non-text focus mark.                                                                                                                                                                                                                                                                                               |

ANSI 0 is exempt on dark canvases; ANSI 0, 7, and 15 are exempt on light canvases, because light
palettes disagree on which end of the gray axis they invert. The glyph gate is relative because
the fixed attention yellow is about 1.2:1 on Orchbee Light's current surface, which the product
accepts, and the glyph hues never change for contrast.

## GUI files

The GUI cannot run Rust, so `tests/client_files.rs` generates two tracked files from the shipped
themes and fails when either is stale:

| File                                                                                                                                 | Content                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/design-tokens/src/color-themes.generated.css`](../../packages/design-tokens/src/color-themes.generated.css)               | One `[data-theme='<polarity>'][data-color-theme='<id>']` block per named theme, overriding every system color token. The Orchbee pair has no block                                                                            |
| [`packages/terminal/src/color-themes/color-themes.generated.ts`](../../packages/terminal/src/color-themes/color-themes.generated.ts) | Every shipped theme's id, family, polarity, canvas, cursor, resolved selection, and ANSI 0-15 for `@orchbee/terminal`, whether it is a classic, and what the GUI paints under it: ground, panels, raised place, and body text |

A block takes surfaces, text, frames, accents, and statuses from the resolver: canvas, chrome as
`surface-raised`, overlay, the text steps, the frame steps as borders, `accent-action` and
`accent-link`, the four status roles, the machine colors, the Tab-group accents as the syntax colors and as the
Git state colors, which take VS Code's hue for each state and the comment grey for an ignored path, and give a
count of added or removed lines its state's accent, as the
source control graph's lanes, which take the accents nearest to VS Code's, and the
file-type colors, which give Seti's hues the Tab-group accents and its white and greys the text steps they stand
for. States follow the hand-authored mapping's proportions,
shifting text, link, and status foregrounds toward white on dark themes and black on light themes,
and shifting primary-action fill states away from `text-inverse`. The brand honey, the scrims, the overlay
scrollbar thumb, and every Agent status glyph color keep their polarity's hand-authored reference; `pnpm lint:styles` checks
that each block declares exactly its polarity's system colors and keeps those fixed values.

A theme with a shell is laid out as the hand-authored pair is: the ground as `surface-subtle`, the
canvas as `surface-raised`, borders and quiet fills as washes of the ink, `gui-action-primary` for
the primary action, and that pair's proportions for its hover and press. A person's own theme color
replaces the accent's tokens in the window at run time, by
[the GUI's rule](../../docs/frontend/design-tokens.md#theme-color), and never reaches these files.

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

The catalog ships 34 themes: twenty of Orchbee's own and fourteen ports (nine dark, five light).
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
