//! The generator of the GUI's tracked color-theme files and their staleness check. One CSS block
//! per named theme overrides every system color token at the theme's polarity boundary, and a
//! TypeScript module carries every shipped theme's terminal colors for `@orchbee/terminal`.
//!
//! The comparison fails when a tracked file differs from what the shipped themes generate;
//! `pnpm lint:styles` checks each generated block against the registry's system color inventory
//! and the colors a named theme never changes.
//! `pnpm generate:color-themes` runs it with `ORCHBEE_GENERATE_COLOR_THEMES` set to rewrite the
//! files instead; `ORCHBEE_COLOR_THEMES_OUT_DIR` redirects them, and the theme files listed in
//! `ORCHBEE_COLOR_THEMES_EXTRA` join the output there for review without shipping.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use orchbee_color_themes::{Fill, Grounds, Polarity, Rgb, Roles, Theme, orchbee, shipped};

use crate::colorimetry::{contrast, oklab_chroma, srgb_composite, vivid};

const CSS_PATH: &str = "packages/design-tokens/src/color-themes.generated.css";
const TERMINAL_PATH: &str = "packages/terminal/src/color-themes/color-themes.generated.ts";

const CSS_HEADER: &str = "\
/*
 * Generated from crates/color-themes by `pnpm generate:color-themes`; do not edit.
 * Each block overrides every system color of one named theme at its polarity boundary. The
 * Orchbee pair keeps the hand-authored mapping in tokens.css and has no block.
 */
";

const TERMINAL_HEADER: &str = "\
// Generated from crates/color-themes by `pnpm generate:color-themes`; do not edit.
import type { TerminalColorTheme, TerminalColorThemePair } from './terminal-color-theme';
";

/// Generator constants shared with the derived-state contrast gate so a mix change updates both.
pub(crate) const GUI_FG_HOVER_KEEP_PERCENT: u8 = 85;
pub(crate) const GUI_FG_PRESSED_KEEP_PERCENT_DARK: u8 = 70;
pub(crate) const GUI_FG_PRESSED_KEEP_PERCENT_LIGHT: u8 = 72;

pub(crate) const fn gui_fg_pressed_keep_percent(dark: bool) -> u8 {
    if dark {
        GUI_FG_PRESSED_KEEP_PERCENT_DARK
    } else {
        GUI_FG_PRESSED_KEEP_PERCENT_LIGHT
    }
}

/// How much of a primary action's fill its hover and its press keep. A theme's own accent, and a
/// color a person chooses, move as the Orchbee pair's does.
pub(crate) fn gui_action_keep_percents(theme: &Theme) -> (u8, u8) {
    if theme.shell().is_some() {
        (91, 82)
    } else {
        (88, 76)
    }
}

pub(crate) const fn gui_status_surface_tints(dark: bool) -> (u8, u8) {
    Roles::status_surface_tints(if dark {
        Polarity::Dark
    } else {
        Polarity::Light
    })
}

const ANSI_KEYS: [&str; 16] = [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "brightBlack",
    "brightRed",
    "brightGreen",
    "brightYellow",
    "brightBlue",
    "brightMagenta",
    "brightCyan",
    "brightWhite",
];

#[test]
fn generated_client_files_match_the_shipped_themes() {
    if env::var_os("ORCHBEE_GENERATE_COLOR_THEMES").is_some() {
        generate();
        return;
    }
    let themes: Vec<&Theme> = shipped().iter().collect();
    let stale: Vec<&str> = client_files(&themes)
        .into_iter()
        .filter(|(path, text)| {
            fs::read_to_string(repository().join(path)).ok().as_deref() != Some(text.as_str())
        })
        .map(|(path, _)| path)
        .collect();
    assert!(
        stale.is_empty(),
        "stale generated color-theme files: {}; run `pnpm generate:color-themes`",
        stale.join(", ")
    );
}

fn repository() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn client_files(themes: &[&Theme]) -> [(&'static str, String); 2] {
    [
        (CSS_PATH, css(themes)),
        (TERMINAL_PATH, terminal_module(themes)),
    ]
}

fn generate() {
    let extra: Vec<Theme> = env::var_os("ORCHBEE_COLOR_THEMES_EXTRA")
        .map(|paths| {
            env::split_paths(&paths)
                .map(|path| {
                    let text = fs::read_to_string(&path)
                        .unwrap_or_else(|error| panic!("{}: {error}", path.display()));
                    Theme::parse(&text)
                        .unwrap_or_else(|error| panic!("{}: {error}", path.display()))
                })
                .collect()
        })
        .unwrap_or_default();
    let out_dir = env::var_os("ORCHBEE_COLOR_THEMES_OUT_DIR").map(PathBuf::from);
    assert!(
        extra.is_empty() || out_dir.is_some(),
        "extra theme files render only into an out dir"
    );
    let mut themes: Vec<&Theme> = shipped().iter().collect();
    for theme in &extra {
        assert!(
            themes.iter().all(|shipped| shipped.id() != theme.id()),
            "{} is already shipped",
            theme.id()
        );
        themes.push(theme);
    }
    for (path, text) in client_files(&themes) {
        let target = out_dir.as_ref().map_or_else(
            || repository().join(path),
            |directory| directory.join(Path::new(path).file_name().expect("file name")),
        );
        fs::write(&target, text).unwrap_or_else(|error| panic!("{}: {error}", target.display()));
    }
}

fn is_default(theme: &Theme) -> bool {
    theme.id() == orchbee(theme.polarity()).id()
}

const fn polarity_name(polarity: Polarity) -> &'static str {
    match polarity {
        Polarity::Light => "light",
        Polarity::Dark => "dark",
    }
}

fn css(themes: &[&Theme]) -> String {
    let mut text = String::from(CSS_HEADER);
    for theme in themes.iter().filter(|theme| !is_default(theme)) {
        text.push_str(&format!(
            "\n[data-theme='{}'][data-color-theme='{}'] {{\n",
            polarity_name(theme.polarity()),
            theme.id()
        ));
        for (name, value) in system_colors(theme) {
            declaration(&mut text, &name, &value);
        }
        text.push_str("}\n");
    }
    text
}

/// Writes one declaration as the repository formatter lays it out: a tab counts two columns, and
/// a `color-mix()` value past column 100 puts one argument on each line.
fn declaration(text: &mut String, name: &str, value: &str) {
    let line = format!("--ob-sys-color-{name}: {value};");
    if line.len() + 2 > 100
        && let Some(arguments) = value
            .strip_prefix("color-mix(")
            .and_then(|rest| rest.strip_suffix(')'))
    {
        text.push_str(&format!("\t--ob-sys-color-{name}: color-mix(\n"));
        let arguments: Vec<&str> = arguments.split(", ").collect();
        for (index, argument) in arguments.iter().enumerate() {
            let separator = if index + 1 < arguments.len() { "," } else { "" };
            text.push_str(&format!("\t\t{argument}{separator}\n"));
        }
        text.push_str("\t);\n");
    } else {
        text.push_str(&format!("\t{line}\n"));
    }
}

/// Every system color of a named theme, in the registry's order. Surfaces, text, frames, accents,
/// and statuses come from the resolver; states mix those roles as the hand-authored mapping does,
/// shifting text, link, and status foregrounds toward white on dark themes and black on light
/// themes, and shifting primary-action fill states away from their label. A theme with its own
/// shell is laid out as the Orchbee pair is: its panels take the canvas color and lie on its
/// ground, and its edges are washes of its ink. The brand honey, the scrims, the Panels' overlay
/// scrollbar thumb, and every Agent status glyph color keep their polarity's hand-authored
/// reference.
fn system_colors(theme: &Theme) -> Vec<(String, String)> {
    let roles = Roles::resolve(theme);
    let grounds = Grounds::resolve(theme, &roles);
    let dark = theme.polarity() == Polarity::Dark;
    let fixed = |light: &str, dark_value: &str| {
        format!(
            "var(--ob-ref-color-{})",
            if dark { dark_value } else { light }
        )
    };
    let scrim = |light: u8, dark_percent: u8| {
        format!(
            "color-mix(in oklch, var(--ob-ref-color-neutral-1000) {}%, transparent)",
            if dark { dark_percent } else { light }
        )
    };
    let alpha = |percent: u8| {
        format!(
            "color-mix(in srgb, {} {percent}%, transparent)",
            roles.text_primary
        )
    };
    let toward = |color: Rgb, percent: u8, other: &str| {
        format!("color-mix(in oklab, {color} {percent}%, {other})")
    };
    let stronger = |color: Rgb, percent: u8| {
        if dark {
            toward(color, percent, "white")
        } else {
            toward(color, percent, "black")
        }
    };
    let hover_fg = |color: Rgb| stronger(color, GUI_FG_HOVER_KEEP_PERCENT);
    let pressed_fg = |color: Rgb| stronger(color, gui_fg_pressed_keep_percent(dark));
    let chrome = roles.surface_chrome.to_string();
    let canvas = roles.surface_canvas.to_string();
    let inverse = roles.text_inverse.to_string();
    let primary = roles.text_primary.to_string();
    let secondary = roles.text_secondary.to_string();
    let muted = roles.text_muted.to_string();
    let own = theme.shell().is_some();
    let placeholder = toward(roles.text_muted, if own { 55 } else { 70 }, &chrome);
    let disabled = toward(roles.text_muted, 55, &chrome);
    let [guide, divider, strong] = match (own, dark) {
        (true, true) => [12, 17, 23].map(alpha),
        // Where the ground is nearly the color of the panels, their edges alone part them.
        (true, false) if grounds.flat => [10, 14, 18].map(alpha),
        (true, false) => [7, 10, 18].map(alpha),
        (false, _) => [
            roles.frame_guide,
            roles.frame_divider,
            roles.frame_unfocused,
        ]
        .map(|c| c.to_string()),
    };
    let panel = if own { canvas.clone() } else { chrome.clone() };
    let filled = |fill: Fill| match fill {
        Fill::Solid(color) => color.to_string(),
        Fill::Wash(percent) => alpha(percent),
    };
    let rail_edge = if grounds.rail_apart {
        "transparent".to_owned()
    } else {
        guide.clone()
    };
    let (hovered, selected) = if own && dark { (6, 10) } else { (8, 11) };
    let focus = roles.accent_focus.to_string();
    let link = roles.accent_link;
    let action = roles.gui_action_primary;
    let on_action = roles.gui_action_primary_text;
    let light_action_text =
        contrast(on_action, Rgb::new(255, 255, 255)) < contrast(on_action, Rgb::new(0, 0, 0));
    let (action_hover, action_pressed) = gui_action_keep_percents(theme);
    let action_shift = |percent: u8| {
        if light_action_text {
            toward(action, percent, "black")
        } else {
            toward(action, percent, "white")
        }
    };
    let (thumb, thumb_hover, thumb_pressed) = if dark { (28, 40, 52) } else { (40, 52, 64) };
    let (tint, tint_hover) = gui_status_surface_tints(dark);
    let mut colors: Vec<(String, String)> = [
        ("brand-accent", fixed("amber-400", "amber-300")),
        ("brand-accent-hover", fixed("amber-300", "amber-200")),
        ("brand-on-accent", fixed("neutral-950", "neutral-950")),
        ("surface-canvas", canvas),
        ("surface-inactive", alpha(6)),
        ("surface-subtle", filled(grounds.subtle)),
        ("surface-raised", panel),
        ("surface-overlay", roles.surface_overlay.to_string()),
        ("surface-ground", grounds.ground.to_string()),
        ("surface-rail", grounds.rail.to_string()),
        ("surface-sidebar", grounds.sidebar.to_string()),
        ("surface-current", grounds.current.to_string()),
        ("surface-conversation", grounds.conversation.to_string()),
        ("surface-message", filled(grounds.message)),
        ("surface-composer", grounds.composer.to_string()),
        ("surface-code", filled(grounds.code)),
        ("surface-inverse", primary.clone()),
        ("surface-hovered", alpha(hovered)),
        ("surface-pressed", alpha(14)),
        ("surface-selected", alpha(selected)),
        ("surface-selected-hover", alpha(14)),
        ("surface-disabled", alpha(8)),
        ("surface-scrim", scrim(55, 70)),
        ("surface-scrim-subtle", scrim(16, 36)),
        ("text-primary", primary.clone()),
        ("text-heading", primary.clone()),
        ("text-secondary", secondary.clone()),
        ("text-label", secondary.clone()),
        ("text-muted", muted.clone()),
        ("text-placeholder", placeholder),
        ("text-disabled", disabled.clone()),
        ("text-inverse", inverse.clone()),
        ("text-link", link.to_string()),
        ("text-link-hover", hover_fg(link)),
        ("text-link-focus", hover_fg(link)),
        ("text-link-pressed", pressed_fg(link)),
        ("icon-primary", primary.clone()),
        ("icon-secondary", secondary),
        ("icon-muted", muted),
        ("icon-inverse", inverse),
        ("icon-hover", primary.clone()),
        ("icon-disabled", disabled.clone()),
        ("border-subtle", guide.clone()),
        ("border-rail", rail_edge),
        ("border-default", divider),
        ("border-strong", strong),
        ("border-focus", focus.clone()),
        ("border-selected", focus),
        ("border-disabled", guide.clone()),
        ("scrollbar-track", "transparent".to_owned()),
        ("scrollbar-thumb", alpha(thumb)),
        ("scrollbar-thumb-hover", alpha(thumb_hover)),
        ("scrollbar-thumb-pressed", alpha(thumb_pressed)),
        (
            "scrollbar-overlay-thumb",
            fixed("overlay-scrollbar-gray", "overlay-scrollbar-gray"),
        ),
        ("action-primary", action.to_string()),
        ("action-primary-hover", action_shift(action_hover)),
        ("action-primary-pressed", action_shift(action_pressed)),
        ("action-primary-text", on_action.to_string()),
        ("action-secondary", alpha(8)),
        ("action-secondary-hover", alpha(11)),
        ("action-secondary-pressed", alpha(14)),
        ("action-secondary-text", primary),
        ("action-disabled", roles.surface_related.to_string()),
        ("action-disabled-text", disabled),
        ("action-disabled-border", guide),
        (
            "status-attention",
            fixed("agent-attention-light", "traffic-light-yellow"),
        ),
        (
            "status-working",
            fixed("agent-working-light", "agent-working-dark"),
        ),
        ("status-agent-idle", fixed("gray-500", "groknight-gray")),
        (
            "status-agent-done",
            fixed("agent-done-light", "traffic-light-green"),
        ),
        (
            "status-agent-error",
            fixed("agent-error-light", "traffic-light-red"),
        ),
        ("status-unread", roles.status_unread.to_string()),
    ]
    .into_iter()
    .map(|(name, value)| (name.to_owned(), value))
    .collect();
    for (status, color) in [
        ("info", roles.status_info),
        ("success", roles.status_success),
        ("warning", roles.status_warning),
        ("danger", roles.status_error),
    ] {
        let tinted = |percent: u8| format!("color-mix(in oklch, {color} {percent}%, transparent)");
        for (variant, value) in [
            ("", color.to_string()),
            ("-hover", hover_fg(color)),
            ("-pressed", pressed_fg(color)),
            ("-surface", tinted(tint)),
            ("-surface-hover", tinted(tint_hover)),
            ("-border", toward(color, 50, &chrome)),
            ("-border-hover", toward(color, 65, &chrome)),
            ("-text", color.to_string()),
            ("-text-hover", hover_fg(color)),
            ("-text-pressed", pressed_fg(color)),
        ] {
            colors.push((format!("status-{status}{variant}"), value));
        }
    }
    for (name, tint) in diff_tints(theme, &roles) {
        colors.push((name, tint));
    }
    let magenta = theme.ansi()[5].value();
    for (index, color) in [
        roles.accent_action,
        roles.status_success,
        roles.status_warning,
        magenta,
        roles.status_error,
    ]
    .into_iter()
    .enumerate()
    {
        colors.push((format!("data-{}", index + 1), color.to_string()));
    }
    // A file type's icon: Seti's hues take the theme's Tab-group accents, and its white and greys
    // the text steps they stand for.
    for (hue, color) in [
        ("blue", roles.tab_groups.blue),
        ("green", roles.tab_groups.green),
        ("grey", roles.text_disabled),
        ("grey-light", roles.text_muted),
        ("ignore", roles.text_disabled),
        ("orange", roles.tab_groups.orange),
        ("pink", roles.tab_groups.pink),
        ("purple", roles.tab_groups.purple),
        ("red", roles.tab_groups.red),
        ("white", roles.text_primary),
        ("yellow", roles.tab_groups.yellow),
    ] {
        colors.push((format!("file-type-{hue}"), color.to_string()));
    }
    // A path's Git state takes the Tab-group accent of its VS Code hue, already at body contrast,
    // and an ignored path the comment grey. A count of added or removed lines takes its state's
    // accent: only the Orchbee pair has quieter colors of its own for it.
    let accents = &roles.tab_groups;
    for (state, color) in [
        ("added", accents.green),
        ("conflicting", accents.red),
        ("deleted", accents.red),
        ("ignored", accents.grey),
        ("lines-added", accents.green),
        ("lines-removed", accents.red),
        ("modified", accents.yellow),
        ("renamed", accents.green),
        ("stage-deleted", accents.red),
        ("stage-modified", accents.yellow),
        ("submodule", accents.blue),
        ("untracked", accents.green),
    ] {
        colors.push((format!("git-{state}"), color.to_string()));
    }
    // The source control graph's lanes take the Tab-group accents nearest to VS Code's hues.
    for (lane, color) in [
        ("base", accents.orange),
        ("current", accents.blue),
        ("lane-1", accents.yellow),
        ("lane-2", accents.pink),
        ("lane-3", accents.red),
        ("lane-4", accents.cyan),
        ("lane-5", accents.green),
        ("remote", accents.purple),
    ] {
        colors.push((format!("git-graph-{lane}"), color.to_string()));
    }
    // A saved machine's color by name, raised onto the theme as the TUI writes it.
    for ((name, _), color) in orchbee_color_themes::MACHINE_COLORS
        .iter()
        .zip(roles.machines)
    {
        colors.push((format!("machine-{name}"), color.to_string()));
    }
    // Highlighted code takes the theme's Tab-group accents, each already raised to body contrast.
    let groups = roles.tab_groups;
    for (role, color) in [
        ("comment", groups.grey),
        ("keyword", groups.purple),
        ("string", groups.green),
        ("constant", groups.orange),
        ("type", groups.yellow),
        ("tag", groups.red),
        ("attribute", groups.cyan),
        ("variable", groups.blue),
    ] {
        colors.push((format!("syntax-{role}"), color.to_string()));
    }
    colors
}

/// A diff's lines that came and went, and the changed words that lie over one: the theme's own hues for
/// success and danger, but vivid, since a tint of the dark or pale step that text takes is next to gray.
/// They are as strong as the Orchbee pair's, and less only where a theme's code would not read on them.
fn diff_tints(theme: &Theme, roles: &Roles) -> Vec<(String, String)> {
    let accents = &roles.tab_groups;
    let code = [
        accents.grey,
        accents.purple,
        accents.green,
        accents.orange,
        accents.yellow,
        accents.red,
        accents.cyan,
        accents.blue,
    ];
    let strongest = |color: Rgb, ground: Rgb, most: u8| {
        (1..=most)
            .rev()
            .find(|&percent| {
                let filled = srgb_composite(color, ground, percent);
                code.iter().all(|&ink| contrast(ink, filled) >= 4.5)
            })
            .unwrap_or(1)
    };
    let (success, danger) = (roles.status_success, roles.status_error);
    let changes = match theme.polarity() {
        Polarity::Light => [
            ("added", vivid(success, 0.72, 0.17), 20, 18),
            ("removed", vivid(danger, 0.64, 0.2), 16, 14),
        ],
        Polarity::Dark => [
            ("added", vivid(success, 0.63, 0.17), 26, 16),
            ("removed", vivid(danger, 0.58, 0.2), 24, 24),
        ],
    };
    changes
        .into_iter()
        .flat_map(|(change, color, line, words)| {
            let line = strongest(color, roles.surface_canvas, line);
            let under = srgb_composite(color, roles.surface_canvas, line);
            [("", line), ("-words", strongest(color, under, words))].map(|(part, percent)| {
                (
                    format!("diff-{change}{part}"),
                    format!("color-mix(in oklch, {color} {percent}%, transparent)"),
                )
            })
        })
        .collect()
}

/// What the GUI paints under a theme, for a color that has to be told from it or read on it.
struct WindowColors {
    ground: Rgb,
    panel: Rgb,
    raised: Rgb,
    ink: Rgb,
    /// The further grounds the theme names for parts of the window, each once.
    others: Vec<Rgb>,
}

/// `tokens.css` writes the Orchbee pair's colors by hand, and the GUI's theme color test holds these
/// to it.
fn window_colors(theme: &Theme) -> WindowColors {
    if is_default(theme) {
        let [ground, panel, raised, ink] = match theme.polarity() {
            Polarity::Light => [0xf3_f1_ed, 0xfc_fc_fc, 0xfc_fc_fc, 0x14_14_14],
            Polarity::Dark => [0x17_17_17, 0x1e_1e_1e, 0x26_26_26, 0xfa_fa_fa],
        }
        .map(|packed: u32| {
            let [_, red, green, blue] = packed.to_be_bytes();
            Rgb::new(red, green, blue)
        });
        return WindowColors {
            ground,
            panel,
            raised,
            ink,
            others: Vec::new(),
        };
    }
    let roles = Roles::resolve(theme);
    let ground = Grounds::resolve(theme, &roles).ground;
    let panel = if theme.shell().is_some() {
        roles.surface_canvas
    } else {
        roles.surface_chrome
    };
    let raised = roles.surface_overlay;
    let mut others = Vec::new();
    for color in theme.part_grounds() {
        if ![ground, panel, raised].contains(&color) && !others.contains(&color) {
            others.push(color);
        }
    }
    WindowColors {
        ground,
        panel,
        raised,
        ink: roles.text_primary,
        others,
    }
}

/// Where the GUI lists a theme: the ports apart from Orchbee's own, and among those the ones whose
/// ground reads as a gray apart from the ones whose ground has a hue.
fn group(theme: &Theme, ground: Rgb) -> &'static str {
    if !is_default(theme) && theme.shell().is_none() {
        "classic"
    } else if oklab_chroma(ground) < 0.0075 {
        "neutral"
    } else {
        "tinted"
    }
}

fn terminal_module(themes: &[&Theme]) -> String {
    let mut text = String::from(TERMINAL_HEADER);
    text.push_str("\n/** The Orchbee pair, the default theme of each polarity. */\n");
    text.push_str("export const orchbeeTerminalColorThemes: TerminalColorThemePair = {\n");
    for polarity in [Polarity::Dark, Polarity::Light] {
        text.push_str(&format!("\t{}: ", polarity_name(polarity)));
        terminal_theme(&mut text, orchbee(polarity), 1);
        text.push_str(",\n");
    }
    text.push_str("};\n");
    text.push_str("\n/** Every other shipped theme, in the crate's stable order. */\n");
    text.push_str("export const namedTerminalColorThemes: readonly TerminalColorTheme[] = [");
    let named: Vec<&&Theme> = themes.iter().filter(|theme| !is_default(theme)).collect();
    if named.is_empty() {
        text.push_str("];\n");
    } else {
        text.push('\n');
        for theme in named {
            text.push('\t');
            terminal_theme(&mut text, theme, 1);
            text.push_str(",\n");
        }
        text.push_str("];\n");
    }
    text
}

fn terminal_theme(text: &mut String, theme: &Theme, depth: usize) {
    let indent = "\t".repeat(depth + 1);
    let roles = Roles::resolve(theme);
    let window = window_colors(theme);
    let side = theme.shell().and_then(|shell| shell.side.as_deref());
    let canvas = theme.canvas();
    let selection_foreground = canvas
        .selection_foreground
        .map_or(canvas.foreground, |color| color.value());
    text.push_str("{\n");
    for (key, value) in [
        ("id", format!("'{}'", theme.id())),
        ("family", format!("'{}'", theme.family())),
        ("polarity", format!("'{}'", polarity_name(theme.polarity()))),
        ("group", format!("'{}'", group(theme, window.ground))),
        (
            "side",
            side.map_or_else(|| "null".to_owned(), |side| format!("'{side}'")),
        ),
        ("background", hex_literal(canvas.background)),
        ("foreground", hex_literal(canvas.foreground)),
        ("cursor", hex_literal(canvas.cursor.value())),
        ("cursorText", hex_literal(canvas.cursor_text)),
        ("selectionBackground", hex_literal(roles.surface_selection)),
        ("selectionForeground", hex_literal(selection_foreground)),
    ] {
        text.push_str(&format!("{indent}{key}: {value},\n"));
    }
    text.push_str(&format!("{indent}window: {{\n"));
    for (key, color) in [
        ("ground", window.ground),
        ("panel", window.panel),
        ("raised", window.raised),
        ("ink", window.ink),
    ] {
        text.push_str(&format!("{indent}\t{key}: {},\n", hex_literal(color)));
    }
    let others: Vec<String> = window.others.into_iter().map(hex_literal).collect();
    text.push_str(&format!("{indent}\tothers: [{}],\n", others.join(", ")));
    text.push_str(&format!("{indent}}},\n"));
    text.push_str(&format!("{indent}ansi: {{\n"));
    for (key, color) in ANSI_KEYS.iter().zip(theme.ansi()) {
        text.push_str(&format!(
            "{indent}\t{key}: {},\n",
            hex_literal(color.value())
        ));
    }
    text.push_str(&format!("{indent}}},\n"));
    text.push_str(&"\t".repeat(depth));
    text.push('}');
}

fn hex_literal(color: Rgb) -> String {
    format!("0x{:02x}_{:02x}_{:02x}", color.red, color.green, color.blue)
}
