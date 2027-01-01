//! Semantic theme roles and shipped themes for Orchbee-drawn chrome.
//!
//! Pure data: no environment reads, no clock, no I/O. Host detection lives with the
//! terminal-environment owner; this module chooses between a shipped theme and Terminal colors,
//! maps the semantic roles of `docs/tui/visual-foundations.md` to concrete values, and quantizes
//! them once to the detected color level.

// module-layer: values

use crate::{
    terminal_events::keys::{KeyLabelGlyphs, KeyLabels, LabelStyle},
    xterm_palette::{ANSI16_SRGB, INDEXED_SRGB},
};
use ratatui::{
    style::{Color, Modifier, Style},
    widgets::BorderType,
};
mod data;
mod host_colors;
mod name;
mod shipped;
mod source;
mod tab_groups;
pub(crate) use data::{DATA_PARTS, DataPalette};
pub use host_colors::{HostColorEnvironment, resolve_color_level};
pub use name::ThemeName;
pub(crate) use source::{ColorPreferences, named_themes_available};
#[cfg(test)]
pub(crate) use source::{Resolution, TerminalReason};
pub(crate) use tab_groups::TabGroupPalette;

/// One semantic color role. Rendering code references roles only;
/// `Color::Rgb`, `Color::Indexed`, and named ANSI variants appear only here
/// and in shipped theme values.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Role {
    TextPrimary,
    TextSecondary,
    /// Quieter than secondary, for labels that only group what follows them.
    TextMuted,
    TextDisabled,
    TextInverse,
    AccentAction,
    AccentDestructive,
    AccentFocus,
    AccentSelection,
    #[cfg(any(test, feature = "test-support"))]
    AccentLink,
    StatusSuccess,
    StatusWarning,
    StatusError,
    StatusInfo,
    StatusPending,
    StatusWorking,
    StatusIdle,
    AgentAttention,
    AgentDone,
    AgentError,
    FrameFocused,
    FrameUnfocused,
    FrameDivider,
    FrameGuide,
    SurfaceCanvas,
    SurfaceChrome,
    SurfaceStrip,
    SurfaceOverlay,
    SurfaceField,
    SurfaceHover,
    SurfacePressed,
    SurfaceSelection,
    SurfaceCurrent,
    SurfaceRelated,
    SurfaceInactive,
    /// The primary action's fill, under `TextInverse`.
    SurfaceActionPrimary,
    SurfaceActionPrimaryHover,
    SurfaceActionPrimaryPressed,
    /// The ordinary action's fill, under `TextPrimary`.
    SurfaceActionSecondary,
    SurfaceActionSecondaryHover,
    SurfaceActionSecondaryPressed,
    HintKey,
    HintLabel,
}

impl Role {
    /// Test/validator helper for totality checks; production consumes roles
    /// individually.
    #[cfg(test)]
    pub(crate) const ALL: [Self; 43] = [
        Self::TextPrimary,
        Self::TextSecondary,
        Self::TextMuted,
        Self::TextDisabled,
        Self::TextInverse,
        Self::AccentAction,
        Self::AccentDestructive,
        Self::AccentFocus,
        Self::AccentSelection,
        Self::AccentLink,
        Self::StatusSuccess,
        Self::StatusWarning,
        Self::StatusError,
        Self::StatusInfo,
        Self::StatusPending,
        Self::StatusWorking,
        Self::StatusIdle,
        Self::AgentAttention,
        Self::AgentDone,
        Self::AgentError,
        Self::FrameFocused,
        Self::FrameUnfocused,
        Self::FrameDivider,
        Self::FrameGuide,
        Self::SurfaceCanvas,
        Self::SurfaceChrome,
        Self::SurfaceStrip,
        Self::SurfaceOverlay,
        Self::SurfaceField,
        Self::SurfaceHover,
        Self::SurfacePressed,
        Self::SurfaceSelection,
        Self::SurfaceCurrent,
        Self::SurfaceRelated,
        Self::SurfaceInactive,
        Self::SurfaceActionPrimary,
        Self::SurfaceActionPrimaryHover,
        Self::SurfaceActionPrimaryPressed,
        Self::SurfaceActionSecondary,
        Self::SurfaceActionSecondaryHover,
        Self::SurfaceActionSecondaryPressed,
        Self::HintKey,
        Self::HintLabel,
    ];

    /// Agent state and status roles, whose hue carries meaning even on a one-cell glyph.
    const fn is_state_hue(self) -> bool {
        matches!(
            self,
            Self::StatusSuccess
                | Self::StatusWarning
                | Self::StatusError
                | Self::StatusInfo
                | Self::StatusPending
                | Self::StatusWorking
                | Self::StatusIdle
                | Self::AgentAttention
                | Self::AgentDone
                | Self::AgentError
        )
    }
}

/// The detected host color level, supplied by the environment owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ColorLevel {
    Monochrome,
    Truecolor,
    Ansi256,
    Ansi16,
}

/// Background polarity an RGB theme is designed for. The terminal-native theme
/// carries none: it must work on an unknown host appearance.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Polarity {
    Dark,
    Light,
}

impl Polarity {
    /// The polarity a named theme slot follows under System; unknown appearance has none.
    pub(crate) const fn of_host(host: crate::host_appearance::HostAppearance) -> Option<Self> {
        match host {
            crate::host_appearance::HostAppearance::Dark => Some(Self::Dark),
            crate::host_appearance::HostAppearance::Light => Some(Self::Light),
            crate::host_appearance::HostAppearance::Unknown => None,
        }
    }
}

/// The host-safe vocabulary selected for authored chrome glyphs and key labels.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum GlyphMode {
    Unicode,
    #[cfg(any(test, feature = "test-support"))]
    Simplified,
}

/// Non-ASCII chrome glyphs with a declared ASCII fallback, resolved once for a
/// UTF-8 or simplified-glyph host.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct GlyphSet {
    mode: GlyphMode,
    /// The modifier style of the keyboard whose keys the labels name.
    key_label_style: LabelStyle,
    /// Truncation marker. `…` is East Asian ambiguous width; `..` is the
    /// ASCII form.
    pub(crate) ellipsis: &'static str,
    /// Separator inside frame titles, list rows and a card's lines.
    pub(crate) middle_dot: &'static str,
    /// Status glyph used in the sidebar session section.
    pub(crate) status_bullet: &'static str,
    /// A Tab whose file has unsaved changes, in its close control's place on the Tab row.
    pub(crate) unsaved_mark: &'static str,
    /// One character of a secret field, shown in place of each typed character.
    pub(crate) secret_mask: &'static str,
    /// The sign before the lines uncommitted changes remove: a minus sign, as wide as the `+`
    /// before the lines they add.
    pub(crate) git_removed: &'static str,
    /// Active marker in navigator and context lists.
    pub(crate) active_marker: &'static str,
    /// The checked option in a menu's checked track, such as a group's applied color.
    pub(crate) checked_marker: &'static str,
    /// Reversible keyboard-navigation anchor within a collection.
    pub(crate) navigation_marker: &'static str,
    /// A single choice's marker, not chosen and chosen.
    pub(crate) choice_off: &'static str,
    pub(crate) choice_on: &'static str,
    /// One-cell rule between strip regions, such as pinned and ordinary Tabs.
    pub(crate) vertical_rule: &'static str,
    /// One-cell scrollbar chrome, including host-safe ASCII alternatives.
    pub(crate) scrollbar_track: &'static str,
    pub(crate) scrollbar_thumb: &'static str,
    /// Project disclosure, with one-cell ASCII fallbacks.
    pub(crate) disclosure_open: &'static str,
    pub(crate) disclosure_closed: &'static str,
    /// Beside the head of the column a list is ordered by: from the smallest, and from the largest.
    pub(crate) ascending: &'static str,
    pub(crate) descending: &'static str,
    /// A Workspace without Agents, which has no disclosure, leads its name with this mark in the
    /// disclosure's place, as the GUI gives every Workspace its folder; the current Workspace's is
    /// solid.
    pub(crate) workspace_mark: &'static str,
    pub(crate) workspace_mark_current: &'static str,
    /// Another machine's Workspace leads its name with this globe, colored as this computer's
    /// Workspace's mark is, and with the second while that machine is disconnected; under the
    /// pointer or focus a Workspace with Agents shows its disclosure there instead.
    pub(crate) workspace_remote: &'static str,
    pub(crate) workspace_disconnected: &'static str,
    /// A terminal that runs no Agent, in an Agent state glyph's place: on its main Agent row, in a
    /// status line, in the one-Tab title row and in a Panel's terminal list.
    pub(crate) terminal_mark: &'static str,
    /// One-cell vertical guide connecting sibling Agents to their Workspace and running down an
    /// expanded Tab Group's members in the Tab list, and the strip's member mark where no group
    /// color shows.
    pub(crate) tree_guide: &'static str,
    /// The guide's stretch beside the current Agent in the sidebar.
    pub(crate) tree_guide_current: &'static str,
    /// The sidebar toggle's glyph while it hides the visible sidebar and while it shows the hidden
    /// one. The ASCII forms appear only inside that bracketed toggle, never in a marker track.
    pub(crate) sidebar_hide: &'static str,
    pub(crate) sidebar_show: &'static str,
    /// A floating window's expand control, inside its brackets.
    pub(crate) floating_resize: &'static str,
    /// The eye beside a part of an Agent's card, inside its brackets: open while the sidebar's rows
    /// show the part, closed while they leave it out.
    pub(crate) eye_open: &'static str,
    pub(crate) eye_closed: &'static str,
    /// The controls beside a narrow strip's current item that show the item before and after it.
    pub(crate) previous: &'static str,
    pub(crate) next: &'static str,
    /// Upper and lower half blocks that show half a fill on a touch-spaced list's blank lines;
    /// a host without them keeps every fill to its text lines.
    pub(crate) half_blocks: Option<(&'static str, &'static str)>,
    /// The parts of a cell that a chart's columns may end in, the lowest first; without any they end
    /// in whole cells.
    pub(crate) bar_ends: &'static [&'static str],
    /// A whole cell of each part of a chart, where no color tells the parts apart; the first is a
    /// full cell in every part's color where one does.
    pub(crate) data_marks: [&'static str; DATA_PARTS],
    /// Beside the name of a part of a chart, in the part's color.
    pub(crate) data_sign: &'static str,
    /// A thin bar that says a share: its cells, the half cell it may end with, and the track of
    /// one that has a whole to fill.
    pub(crate) meter: &'static str,
    pub(crate) meter_half: Option<&'static str>,
    pub(crate) meter_track: &'static str,
    /// One-cell Working frames; every frame has the same display width.
    pub(crate) working_frames: &'static [&'static str],
    /// An Agent at rest, beside the solid Working frame.
    pub(crate) agent_at_rest: &'static str,
}

impl GlyphSet {
    pub(crate) const UTF8: Self = Self {
        mode: GlyphMode::Unicode,
        key_label_style: LabelStyle::for_host(),
        ellipsis: "…",
        middle_dot: "·",
        status_bullet: "•",
        unsaved_mark: "•",
        secret_mask: "•",
        git_removed: "−",
        active_marker: "*",
        checked_marker: "✓",
        navigation_marker: "›",
        choice_off: "○",
        choice_on: "●",
        vertical_rule: "│",
        scrollbar_track: "│",
        scrollbar_thumb: "┃",
        disclosure_open: "▾",
        disclosure_closed: "▸",
        ascending: "↑",
        descending: "↓",
        workspace_mark: "▫",
        workspace_mark_current: "▪",
        workspace_remote: "⊕",
        workspace_disconnected: "⊘",
        terminal_mark: ">",
        tree_guide: "│",
        tree_guide_current: "┃",
        sidebar_hide: "«",
        sidebar_show: "»",
        floating_resize: "□",
        eye_open: "◉",
        eye_closed: "◌",
        previous: "‹",
        next: "›",
        half_blocks: Some(("▀", "▄")),
        bar_ends: &["▁", "▂", "▃", "▄", "▅", "▆", "▇"],
        data_marks: ["█", "░", "▓", "▒", "═", "·"],
        data_sign: "■",
        meter: "━",
        meter_half: Some("╸"),
        meter_track: "─",
        working_frames: &["⬢"],
        agent_at_rest: "⬡",
    };

    #[cfg(any(test, feature = "test-support"))]
    pub(crate) const ASCII: Self = Self {
        mode: GlyphMode::Simplified,
        key_label_style: LabelStyle::for_host(),
        ellipsis: "..",
        middle_dot: "-",
        status_bullet: "*",
        unsaved_mark: "*",
        secret_mask: "*",
        git_removed: "-",
        active_marker: "*",
        checked_marker: "*",
        navigation_marker: ">",
        choice_off: "( )",
        choice_on: "(*)",
        vertical_rule: "|",
        scrollbar_track: "|",
        scrollbar_thumb: "#",
        disclosure_open: "v",
        disclosure_closed: ">",
        ascending: "^",
        descending: "v",
        workspace_mark: "o",
        workspace_mark_current: "@",
        workspace_remote: "=",
        workspace_disconnected: "!",
        terminal_mark: "$",
        tree_guide: "|",
        tree_guide_current: "#",
        sidebar_hide: "<",
        sidebar_show: ">",
        floating_resize: "^",
        eye_open: "o",
        eye_closed: "-",
        previous: "<",
        next: ">",
        half_blocks: None,
        bar_ends: &[],
        data_marks: ["#", "=", "+", "-", ":", "."],
        data_sign: "#",
        meter: "=",
        meter_half: None,
        meter_track: "-",
        working_frames: &["-", "\\", "|", "/"],
        agent_at_rest: "o",
    };

    pub(crate) const fn mode(self) -> GlyphMode {
        self.mode
    }

    /// The key-label vocabulary that matches this glyph set.
    pub(crate) const fn key_labels(self) -> KeyLabels {
        KeyLabels {
            style: self.key_label_style,
            glyphs: match self.mode {
                GlyphMode::Unicode => KeyLabelGlyphs::Unicode,
                #[cfg(any(test, feature = "test-support"))]
                GlyphMode::Simplified => KeyLabelGlyphs::Ascii,
            },
        }
    }

    #[cfg(test)]
    #[must_use]
    pub(crate) fn resolve(utf8: bool) -> Self {
        if utf8 { Self::UTF8 } else { Self::ASCII }
    }
}

/// One concrete value per semantic role. A field per role makes a theme with a
/// missing role invalid at compile time.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct RoleStyles {
    pub(crate) text_primary: Style,
    pub(crate) text_secondary: Style,
    pub(crate) text_muted: Style,
    pub(crate) text_disabled: Style,
    pub(crate) text_inverse: Style,
    pub(crate) accent_action: Style,
    pub(crate) accent_destructive: Style,
    pub(crate) accent_focus: Style,
    pub(crate) accent_selection: Style,
    #[cfg(any(test, feature = "test-support"))]
    pub(crate) accent_link: Style,
    pub(crate) status_success: Style,
    pub(crate) status_warning: Style,
    pub(crate) status_error: Style,
    pub(crate) status_info: Style,
    pub(crate) status_pending: Style,
    pub(crate) status_working: Style,
    pub(crate) status_idle: Style,
    pub(crate) agent_attention: Style,
    pub(crate) agent_done: Style,
    pub(crate) agent_error: Style,
    pub(crate) frame_focused: Style,
    pub(crate) frame_unfocused: Style,
    pub(crate) frame_divider: Style,
    pub(crate) frame_guide: Style,
    pub(crate) surface_canvas: Style,
    pub(crate) surface_chrome: Style,
    pub(crate) surface_strip: Style,
    pub(crate) surface_overlay: Style,
    pub(crate) surface_field: Style,
    pub(crate) surface_hover: Style,
    pub(crate) surface_pressed: Style,
    pub(crate) surface_selection: Style,
    pub(crate) surface_current: Style,
    pub(crate) surface_related: Style,
    pub(crate) surface_inactive: Style,
    pub(crate) surface_action_primary: Style,
    pub(crate) surface_action_primary_hover: Style,
    pub(crate) surface_action_primary_pressed: Style,
    pub(crate) surface_action_secondary: Style,
    pub(crate) surface_action_secondary_hover: Style,
    pub(crate) surface_action_secondary_pressed: Style,
    pub(crate) hint_key: Style,
    pub(crate) hint_label: Style,
}

impl RoleStyles {
    fn style(&self, role: Role) -> Style {
        match role {
            Role::TextPrimary => self.text_primary,
            Role::TextSecondary => self.text_secondary,
            Role::TextMuted => self.text_muted,
            Role::TextDisabled => self.text_disabled,
            Role::TextInverse => self.text_inverse,
            Role::AccentAction => self.accent_action,
            Role::AccentDestructive => self.accent_destructive,
            Role::AccentFocus => self.accent_focus,
            Role::AccentSelection => self.accent_selection,
            #[cfg(any(test, feature = "test-support"))]
            Role::AccentLink => self.accent_link,
            Role::StatusSuccess => self.status_success,
            Role::StatusWarning => self.status_warning,
            Role::StatusError => self.status_error,
            Role::StatusInfo => self.status_info,
            Role::StatusPending => self.status_pending,
            Role::StatusWorking => self.status_working,
            Role::StatusIdle => self.status_idle,
            Role::AgentAttention => self.agent_attention,
            Role::AgentDone => self.agent_done,
            Role::AgentError => self.agent_error,
            Role::FrameFocused => self.frame_focused,
            Role::FrameUnfocused => self.frame_unfocused,
            Role::FrameDivider => self.frame_divider,
            Role::FrameGuide => self.frame_guide,
            Role::SurfaceCanvas => self.surface_canvas,
            Role::SurfaceChrome => self.surface_chrome,
            Role::SurfaceStrip => self.surface_strip,
            Role::SurfaceOverlay => self.surface_overlay,
            Role::SurfaceField => self.surface_field,
            Role::SurfaceHover => self.surface_hover,
            Role::SurfacePressed => self.surface_pressed,
            Role::SurfaceSelection => self.surface_selection,
            Role::SurfaceCurrent => self.surface_current,
            Role::SurfaceRelated => self.surface_related,
            Role::SurfaceInactive => self.surface_inactive,
            Role::SurfaceActionPrimary => self.surface_action_primary,
            Role::SurfaceActionPrimaryHover => self.surface_action_primary_hover,
            Role::SurfaceActionPrimaryPressed => self.surface_action_primary_pressed,
            Role::SurfaceActionSecondary => self.surface_action_secondary,
            Role::SurfaceActionSecondaryHover => self.surface_action_secondary_hover,
            Role::SurfaceActionSecondaryPressed => self.surface_action_secondary_pressed,
            Role::HintKey => self.hint_key,
            Role::HintLabel => self.hint_label,
        }
    }
    fn map(&self, apply: impl Fn(Style) -> Style) -> Self {
        Self {
            text_primary: apply(self.text_primary),
            text_secondary: apply(self.text_secondary),
            text_muted: apply(self.text_muted),
            text_disabled: apply(self.text_disabled),
            text_inverse: apply(self.text_inverse),
            accent_action: apply(self.accent_action),
            accent_destructive: apply(self.accent_destructive),
            accent_focus: apply(self.accent_focus),
            accent_selection: apply(self.accent_selection),
            #[cfg(any(test, feature = "test-support"))]
            accent_link: apply(self.accent_link),
            status_success: apply(self.status_success),
            status_warning: apply(self.status_warning),
            status_error: apply(self.status_error),
            status_info: apply(self.status_info),
            status_pending: apply(self.status_pending),
            status_working: apply(self.status_working),
            status_idle: apply(self.status_idle),
            agent_attention: apply(self.agent_attention),
            agent_done: apply(self.agent_done),
            agent_error: apply(self.agent_error),
            frame_focused: apply(self.frame_focused),
            frame_unfocused: apply(self.frame_unfocused),
            frame_divider: apply(self.frame_divider),
            frame_guide: apply(self.frame_guide),
            surface_canvas: apply(self.surface_canvas),
            surface_chrome: apply(self.surface_chrome),
            surface_strip: apply(self.surface_strip),
            surface_overlay: apply(self.surface_overlay),
            surface_field: apply(self.surface_field),
            surface_hover: apply(self.surface_hover),
            surface_pressed: apply(self.surface_pressed),
            surface_selection: apply(self.surface_selection),
            surface_current: apply(self.surface_current),
            surface_related: apply(self.surface_related),
            surface_inactive: apply(self.surface_inactive),
            surface_action_primary: apply(self.surface_action_primary),
            surface_action_primary_hover: apply(self.surface_action_primary_hover),
            surface_action_primary_pressed: apply(self.surface_action_primary_pressed),
            surface_action_secondary: apply(self.surface_action_secondary),
            surface_action_secondary_hover: apply(self.surface_action_secondary_hover),
            surface_action_secondary_pressed: apply(self.surface_action_secondary_pressed),
            hint_key: apply(self.hint_key),
            hint_label: apply(self.hint_label),
        }
    }
}

/// The Agent traffic-light glyph styles of one polarity: Needs attention, Completed and Failed.
/// Named themes take theirs through the theme resolver; Terminal colors and the dark test theme take
/// them here. Quantization maps both polarities to Yellow, Green and Red at 16 colors.
fn agent_styles(polarity: orchbee_color_themes::Polarity) -> [Style; 3] {
    orchbee_color_themes::agent_colors(polarity)
        .map(|color| Style::new().fg(Color::Rgb(color.red, color.green, color.blue)))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum TerminalColorSource {
    Palette,
    RetainedFrame,
    OuterHost,
}

/// How resting destructive wording meets the unpainted host default background.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum DestructiveRest {
    /// The terminal-native contract: the host palette's own red, key hint included, rests on
    /// the host default without a backing fill.
    HostRed,
    /// Every other theme keeps the resolver's contrast pair wherever the background is unknown.
    Paired,
}

/// A named theme's machine presets, each raised to read on its chrome and on its selection fill.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct MachinePalette {
    pub(super) rest: [Color; 12],
    pub(super) selection: [Color; 12],
}

impl MachinePalette {
    fn quantize(self, level: ColorLevel) -> Self {
        Self {
            rest: self.rest.map(|color| quantize_color(color, level)),
            selection: self.selection.map(|color| quantize_color(color, level)),
        }
    }
}

/// A machine preset where no theme color shows it: 16 colors and `terminal-native` name an ANSI
/// color for each, never the nearest match, so a preset never reads as an Agent state.
fn ansi16_machine_preset(preset: crate::machine_color::Preset, base: Style) -> Style {
    match preset.index() {
        // Cyan and teal.
        0 | 1 => base.fg(Color::Cyan),
        2 => base.fg(Color::LightCyan),
        // Blue and violet.
        3 | 5 => base.fg(Color::LightBlue),
        4 => base.fg(Color::Blue),
        // Purple and magenta.
        6 | 7 => base.fg(Color::Magenta),
        8 => base.fg(Color::LightMagenta),
        9 => base.fg(Color::DarkGray),
        // Slate and grey.
        _ => base.fg(Color::Reset).add_modifier(Modifier::DIM),
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct SelectionAccents {
    accent_action: Color,
    accent_destructive: Color,
    accent_focus: Color,
    #[cfg(any(test, feature = "test-support"))]
    accent_link: Color,
    status_success: Color,
    status_warning: Color,
    status_error: Color,
    status_info: Color,
}

impl SelectionAccents {
    fn color(self, role: Role) -> Option<Color> {
        match role {
            Role::AccentAction => Some(self.accent_action),
            Role::AccentDestructive => Some(self.accent_destructive),
            Role::AccentFocus => Some(self.accent_focus),
            #[cfg(any(test, feature = "test-support"))]
            Role::AccentLink => Some(self.accent_link),
            Role::StatusSuccess => Some(self.status_success),
            Role::StatusWarning => Some(self.status_warning),
            Role::StatusError => Some(self.status_error),
            Role::StatusInfo => Some(self.status_info),
            _ => None,
        }
    }

    fn quantize(self, level: ColorLevel) -> Self {
        Self {
            accent_action: quantize_color(self.accent_action, level),
            accent_destructive: quantize_color(self.accent_destructive, level),
            accent_focus: quantize_color(self.accent_focus, level),
            #[cfg(any(test, feature = "test-support"))]
            accent_link: quantize_color(self.accent_link, level),
            status_success: quantize_color(self.status_success, level),
            status_warning: quantize_color(self.status_warning, level),
            status_error: quantize_color(self.status_error, level),
            status_info: quantize_color(self.status_info, level),
        }
    }
}

/// A complete mapping of roles to concrete styles plus the uniform frame
/// corner option and the resolved glyph set.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Theme {
    #[cfg(any(test, feature = "test-support"))]
    pub(crate) name: &'static str,
    pub(crate) polarity: Option<Polarity>,
    /// The shipped theme a named theme was resolved from; `terminal-native` has none.
    palette: Option<&'static orchbee_color_themes::Theme>,
    pub(crate) corners: BorderType,
    pub(crate) glyphs: GlyphSet,
    color_level: ColorLevel,
    no_color: bool,
    terminal_colors: Option<(Color, Color)>,
    terminal_rgb_colors: Option<(u32, u32)>,
    terminal_color_source: TerminalColorSource,
    terminal_defaults_known: bool,
    destructive_rest: DestructiveRest,
    styles: RoleStyles,
    selection_accents: Option<SelectionAccents>,
    pub(crate) tab_groups: TabGroupPalette,
    pub(crate) data: DataPalette,
    /// A named theme's machine presets; `terminal-native` names ANSI colors instead.
    machines: Option<MachinePalette>,
}

impl Theme {
    /// Named themes align non-cell host padding with the rendered canvas.
    pub fn host_background(&self) -> Option<u32> {
        if self.palette.is_none() || self.no_color {
            return None;
        }
        let (r, g, b) = sampled_color(self.color(Role::SurfaceCanvas))?;
        Some((u32::from(r) << 16) | (u32::from(g) << 8) | u32::from(b))
    }

    /// Whether color tells Agent states apart, so the glyph's shape only says whether the Agent is
    /// at rest. Without color or UTF-8, the shape alone tells every state apart.
    pub(crate) fn agent_glyphs_show_color(&self) -> bool {
        self.glyphs.ellipsis != ".." && !self.no_color && self.color_level != ColorLevel::Monochrome
    }

    /// The filled `⬢` U+2B22 and hollow `⬡` U+2B21 hexagons echo the honeycomb mark. Where color
    /// shows, color names the state and the shape says whether the Agent is at rest, as the GUI's
    /// glyph does: an idle Agent is hollow, an unknown state the status bullet, and every other
    /// state solid, wherever the glyph stands. Otherwise each state keeps its own shape. The
    /// hexagons are East Asian Neutral, so they keep one cell even on hosts that widen
    /// ambiguous-width text.
    pub(crate) fn agent_glyph(
        &self,
        state: orchbee_workbench_protocol::MetadataState,
    ) -> &'static str {
        use orchbee_workbench_protocol::MetadataState::*;
        let working = self.glyphs.working_frames.first().copied().unwrap_or("~");
        if self.agent_glyphs_show_color() {
            return match state {
                Idle => self.glyphs.agent_at_rest,
                Unknown => self.glyphs.status_bullet,
                Working | Blocked | Done | Error => working,
            };
        }
        let ascii = self.glyphs.ellipsis == "..";
        match state {
            Working => working,
            Blocked => "#",
            Done => "+",
            Error => "x",
            Idle => self.glyphs.agent_at_rest,
            Unknown => {
                if ascii {
                    "."
                } else {
                    self.glyphs.status_bullet
                }
            }
        }
    }
    pub(crate) fn agent_role(state: orchbee_workbench_protocol::MetadataState) -> Role {
        use orchbee_workbench_protocol::MetadataState::*;
        match state {
            Working => Role::StatusWorking,
            Blocked => Role::AgentAttention,
            Done => Role::AgentDone,
            Error => Role::AgentError,
            Idle => Role::StatusIdle,
            Unknown => Role::TextSecondary,
        }
    }

    /// A stationary Working hexagon breathes over two seconds; attention keeps its 500 ms pulse.
    pub(crate) fn agent_style(
        &self,
        state: orchbee_workbench_protocol::MetadataState,
        frame: usize,
    ) -> Style {
        let style = self.style(Self::agent_role(state));
        use orchbee_workbench_protocol::MetadataState::{Blocked, Working};
        if self.no_color || self.color_level == ColorLevel::Monochrome {
            return style;
        }
        let motion = match state {
            Working => {
                let phase = (frame % 20) as f64 / 20.0 * std::f64::consts::TAU;
                0.5 + 0.5 * (1.0 + phase.cos()) / 2.0
            }
            Blocked if !(frame / 5).is_multiple_of(2) => 0.5,
            Blocked
            | orchbee_workbench_protocol::MetadataState::Idle
            | orchbee_workbench_protocol::MetadataState::Done
            | orchbee_workbench_protocol::MetadataState::Error
            | orchbee_workbench_protocol::MetadataState::Unknown => 1.0,
        };
        self.faded(style, motion, state == Working)
    }

    /// Blends `style`'s foreground toward the canvas to `intensity` of its strength. Without RGB
    /// for both, a truecolor host may assume a black or white canvas when `assume_canvas` allows;
    /// otherwise a faint enough intensity falls back to DIM.
    fn faded(&self, style: Style, intensity: f64, assume_canvas: bool) -> Style {
        if intensity >= 1.0 {
            return style;
        }
        let colors = match (style.fg, self.styles.surface_canvas.bg) {
            (Some(Color::Rgb(r, g, b)), Some(Color::Rgb(br, bg, bb))) => {
                Some(((r, g, b), (br, bg, bb)))
            }
            (Some(foreground), _) if assume_canvas && self.color_level == ColorLevel::Truecolor => {
                // System surfaces keep Reset even when the outer host's RGB is known. Child
                // terminal preferences must not replace the background used by authored chrome.
                let background = (self.terminal_color_source == TerminalColorSource::OuterHost)
                    .then_some(self.terminal_colors)
                    .flatten()
                    .and_then(|(_, background)| sampled_color(background))
                    .unwrap_or(if self.polarity == Some(Polarity::Light) {
                        (255, 255, 255)
                    } else {
                        (0, 0, 0)
                    });
                sampled_color(foreground).map(|foreground| (foreground, background))
            }
            _ => None,
        };
        match colors {
            Some(((r, g, b), (br, bg, bb))) => {
                let blend = |a: u8, b: u8| {
                    (f64::from(b) + (f64::from(a) - f64::from(b)) * intensity).round() as u8
                };
                style.fg(Color::Rgb(blend(r, br), blend(g, bg), blend(b, bb)))
            }
            _ if intensity < 0.75 => style.add_modifier(Modifier::DIM),
            _ => style,
        }
    }

    /// An expanded group's members and the gaps between them rest on a faint fill of the group's
    /// accent over the Tab strip. A current, selected or pointer surface replaces only that fill;
    /// a color level without the tint keeps the strip.
    pub(crate) fn tab_group_band_style(
        &self,
        color: orchbee_workbench_protocol::TabGroupColor,
        surface: Option<Role>,
        content_role: Option<Role>,
        content: Style,
    ) -> Style {
        let style = self.content_on_surface(Role::SurfaceStrip, surface, content_role, content);
        match (surface, self.tab_groups.tint(color)) {
            (None, Some(tint)) => style.bg(tint),
            _ => style,
        }
    }

    /// A resting group header is a solid block of the group's accent, or a reverse-video block
    /// where no accent shows. Its text takes [`Self::tab_group_chip_text`].
    pub(crate) fn tab_group_chip_style(
        &self,
        color: orchbee_workbench_protocol::TabGroupColor,
        content_role: Option<Role>,
        content: Style,
    ) -> Style {
        let style = self.content_on_surface(Role::SurfaceStrip, None, content_role, content);
        if self.tab_groups.colored(color) {
            style.bg(self.tab_groups.accent(color))
        } else {
            style.add_modifier(Modifier::REVERSED)
        }
    }

    /// The black or white text that contrasts most with a resting group header's accent.
    pub(crate) fn tab_group_chip_text(
        &self,
        color: orchbee_workbench_protocol::TabGroupColor,
    ) -> Style {
        self.tab_groups
            .foreground(color)
            .map_or_else(Style::new, |foreground| Style::new().fg(foreground))
    }

    /// A saved machine's name in its color, from `base`. Truecolor and 256 colors take a preset
    /// as the theme raised it, on a selection onto the selection fill; 16 colors and
    /// `terminal-native` name an ANSI color for each preset. A custom color is written as chosen at
    /// the host's color level. Monochrome keeps `base`.
    pub(crate) fn machine_name_style(
        &self,
        color: crate::machine_color::MachineColor,
        interaction: Option<Role>,
        base: Style,
    ) -> Style {
        use crate::machine_color::MachineColor;
        if self.no_color || self.color_level == ColorLevel::Monochrome {
            return base;
        }
        match color {
            MachineColor::Preset(preset) => match self.machines {
                Some(palette) if self.color_level != ColorLevel::Ansi16 => {
                    base.fg(if matches!(interaction, Some(Role::SurfaceSelection)) {
                        palette.selection[preset.index()]
                    } else {
                        palette.rest[preset.index()]
                    })
                }
                _ => ansi16_machine_preset(preset, base),
            },
            MachineColor::Custom(chosen) => base.fg(quantize_color(
                Color::Rgb(chosen.red, chosen.green, chosen.blue),
                self.color_level,
            )),
        }
    }

    pub(crate) const fn tab_group_accent(
        &self,
        color: orchbee_workbench_protocol::TabGroupColor,
        interaction: Option<Role>,
    ) -> Color {
        if matches!(interaction, Some(Role::SurfaceSelection)) {
            self.tab_groups.accent_on_selection(color)
        } else {
            self.tab_groups.accent(color)
        }
    }

    /// Terminal colors keep the host's palette, but once the appearance is known, from the person's
    /// Light or Dark choice or the settled host polarity, Agent glyphs take that polarity's traffic
    /// light, which reads on its background at every color level.
    #[must_use]
    pub(crate) fn with_agent_polarity(mut self, polarity: Polarity) -> Self {
        let [attention, done, error] = agent_styles(match polarity {
            Polarity::Light => orchbee_color_themes::Polarity::Light,
            Polarity::Dark => orchbee_color_themes::Polarity::Dark,
        });
        self.styles.agent_attention = attention;
        self.styles.agent_done = done;
        self.styles.agent_error = error;
        self
    }

    /// The default theme for an unknown host appearance or color level.
    /// Text and surface roles sit on `Color::Reset`; accent, status, and frame
    /// roles use named ANSI-16 colors; `text-secondary` uses `DIM`, not a gray.
    #[must_use]
    pub fn terminal_native() -> Self {
        let reset = Style::new().fg(Color::Reset);
        let dim = Style::new().fg(Color::Reset).add_modifier(Modifier::DIM);
        // Unknown appearance keeps the dark traffic light; `with_agent_polarity` adopts a known one.
        let [attention, done, error] = agent_styles(orchbee_color_themes::Polarity::Dark);
        Self {
            #[cfg(any(test, feature = "test-support"))]
            name: "terminal-native",
            polarity: None,
            palette: None,
            corners: BorderType::Plain,
            glyphs: GlyphSet::UTF8,
            color_level: ColorLevel::Truecolor,
            terminal_colors: None,
            terminal_rgb_colors: None,
            terminal_color_source: TerminalColorSource::Palette,
            terminal_defaults_known: true,
            destructive_rest: DestructiveRest::HostRed,
            no_color: false,
            styles: RoleStyles {
                text_primary: reset,
                text_secondary: dim,
                // DIM is the quietest host-relative text that stays readable on any host palette.
                text_muted: dim,
                text_disabled: dim,
                text_inverse: reset,
                accent_action: Style::new().fg(Color::Cyan),
                accent_destructive: Style::new().fg(Color::Red),
                accent_focus: Style::new().fg(Color::Cyan),
                accent_selection: Style::new().fg(Color::White).bg(Color::Blue),
                #[cfg(any(test, feature = "test-support"))]
                accent_link: Style::new()
                    .fg(Color::Cyan)
                    .add_modifier(Modifier::UNDERLINED),
                status_success: Style::new().fg(Color::Green),
                status_warning: Style::new().fg(Color::Magenta),
                status_error: Style::new().fg(Color::Red),
                status_info: Style::new().fg(Color::Cyan),
                status_pending: Style::new().fg(Color::Cyan).add_modifier(Modifier::DIM),
                // Working follows the host foreground so it reads on either polarity.
                status_working: reset,
                status_idle: dim,
                agent_attention: attention,
                agent_done: done,
                agent_error: error,
                frame_focused: Style::new().fg(Color::Cyan),
                frame_unfocused: Style::new().fg(Color::DarkGray),
                frame_divider: Style::new().fg(Color::DarkGray),
                frame_guide: Style::new().fg(Color::DarkGray).add_modifier(Modifier::DIM),
                surface_canvas: Style::new().bg(Color::Reset),
                surface_chrome: Style::new().bg(Color::Reset),
                surface_strip: Style::new().bg(Color::Reset),
                surface_overlay: Style::new().bg(Color::Reset),
                // No field fill of its own: form fields draw their bracketed boundary.
                surface_field: Style::new().bg(Color::Reset),
                surface_hover: interaction_surface_fallback(),
                surface_pressed: interaction_surface_fallback(),
                surface_selection: Style::new().bg(Color::Blue),
                // ANSI 7 can sit within a few steps of a light host's default background, so
                // current identity also keeps an underline across the row, as in Monochrome.
                surface_current: Style::new()
                    .fg(Color::Black)
                    .bg(Color::Gray)
                    .add_modifier(Modifier::UNDERLINED),
                // Unknown host colors cannot promise a softer fill; ancestry keeps its marker.
                surface_related: Style::new().bg(Color::Reset),
                surface_inactive: Style::new().bg(Color::Reset),
                // Filled actions have no host fill: a reverse-video band, as hover has.
                surface_action_primary: interaction_surface_fallback(),
                surface_action_primary_hover: interaction_surface_fallback(),
                surface_action_primary_pressed: interaction_surface_fallback(),
                surface_action_secondary: interaction_surface_fallback(),
                surface_action_secondary_hover: interaction_surface_fallback(),
                surface_action_secondary_pressed: interaction_surface_fallback(),
                hint_key: Style::new().fg(Color::Reset).add_modifier(Modifier::BOLD),
                hint_label: dim,
            },
            selection_accents: None,
            tab_groups: TabGroupPalette::TERMINAL,
            data: DataPalette::TERMINAL,
            machines: None,
        }
    }

    /// The RGB theme the render evidence requires alongside `terminal-native`.
    /// Declared dark polarity; a production host-facing RGB theme arrives with
    /// the environment seam — this constructor is test evidence only.
    #[cfg(any(test, feature = "test-support"))]
    #[must_use]
    pub(crate) fn rgb_test_dark() -> Self {
        let [attention, done, error] = agent_styles(orchbee_color_themes::Polarity::Dark);
        Self {
            name: "rgb-test-dark",
            polarity: Some(Polarity::Dark),
            palette: None,
            corners: BorderType::Rounded,
            glyphs: GlyphSet::UTF8,
            color_level: ColorLevel::Truecolor,
            terminal_colors: None,
            terminal_rgb_colors: None,
            terminal_color_source: TerminalColorSource::Palette,
            terminal_defaults_known: true,
            destructive_rest: DestructiveRest::Paired,
            no_color: false,
            styles: RoleStyles {
                text_primary: Style::new().fg(Color::Rgb(211, 218, 232)),
                text_secondary: Style::new().fg(Color::Rgb(133, 146, 171)),
                text_muted: Style::new().fg(Color::Rgb(111, 123, 144)),
                text_disabled: Style::new().fg(Color::Rgb(91, 101, 119)),
                text_inverse: Style::new().fg(Color::Rgb(11, 14, 20)),
                accent_action: Style::new().fg(Color::Rgb(245, 245, 245)),
                accent_destructive: Style::new().fg(Color::Rgb(255, 116, 128)),
                accent_focus: Style::new().fg(Color::Rgb(122, 162, 247)),
                accent_selection: Style::new()
                    .fg(Color::Rgb(211, 218, 232))
                    .bg(Color::Rgb(45, 63, 99)),
                accent_link: Style::new()
                    .fg(Color::Rgb(122, 162, 247))
                    .add_modifier(Modifier::UNDERLINED),
                status_success: Style::new().fg(Color::Rgb(158, 206, 106)),
                status_warning: Style::new().fg(Color::Rgb(232, 179, 95)),
                status_error: Style::new().fg(Color::Rgb(247, 118, 142)),
                status_info: Style::new().fg(Color::Rgb(125, 207, 255)),
                status_working: Style::new().fg(Color::Rgb(229, 229, 229)),
                status_idle: Style::new().fg(Color::Rgb(88, 88, 88)),
                agent_attention: attention,
                agent_done: done,
                agent_error: error,
                status_pending: Style::new()
                    .fg(Color::Rgb(133, 146, 171))
                    .add_modifier(Modifier::DIM),
                frame_focused: Style::new().fg(Color::Rgb(122, 162, 247)),
                frame_unfocused: Style::new().fg(Color::Rgb(52, 61, 78)),
                frame_divider: Style::new().fg(Color::Rgb(52, 61, 78)),
                frame_guide: Style::new().fg(Color::Rgb(36, 43, 55)),
                surface_canvas: Style::new().bg(Color::Rgb(11, 14, 20)),
                surface_chrome: Style::new().bg(Color::Rgb(11, 14, 20)),
                surface_strip: Style::new().bg(Color::Rgb(24, 29, 38)),
                surface_overlay: Style::new().bg(Color::Rgb(18, 23, 32)),
                surface_field: Style::new().bg(Color::Rgb(32, 37, 46)),
                surface_hover: Style::new().bg(Color::Rgb(38, 38, 38)),
                surface_pressed: Style::new().bg(Color::Rgb(64, 64, 64)),
                surface_selection: Style::new().bg(Color::Rgb(45, 63, 99)),
                surface_current: Style::new().bg(Color::Rgb(33, 39, 49)),
                surface_related: Style::new().bg(Color::Rgb(22, 27, 35)),
                surface_inactive: Style::new().bg(Color::Rgb(11, 14, 20)),
                surface_action_primary: Style::new().bg(Color::Rgb(245, 245, 245)),
                surface_action_primary_hover: Style::new().bg(Color::Rgb(250, 250, 250)),
                surface_action_primary_pressed: Style::new().bg(Color::Rgb(229, 229, 229)),
                surface_action_secondary: Style::new().bg(Color::Rgb(38, 38, 38)),
                surface_action_secondary_hover: Style::new().bg(Color::Rgb(33, 39, 49)),
                surface_action_secondary_pressed: Style::new().bg(Color::Rgb(64, 64, 64)),
                hint_key: Style::new()
                    .fg(Color::Rgb(211, 218, 232))
                    .add_modifier(Modifier::BOLD),
                hint_label: Style::new().fg(Color::Rgb(133, 146, 171)),
            },
            selection_accents: None,
            tab_groups: TabGroupPalette::TERMINAL,
            data: DataPalette::TERMINAL,
            machines: None,
        }
    }

    #[must_use]
    pub(crate) fn style(&self, role: Role) -> Style {
        self.styles.style(role)
    }

    /// The concrete fill color a half block can show for `role`. Only a named theme with color
    /// paints one: a reverse-video or host-default fill has no color to draw half of, and
    /// `terminal-native` fills rest on host palette entries that its underlines already carry.
    #[must_use]
    pub(crate) fn half_block_fill(&self, role: Role) -> Option<Color> {
        let style = self.style(role);
        (self.palette.is_some()
            && !self.no_color
            && self.color_level != ColorLevel::Monochrome
            && !style.add_modifier.contains(Modifier::REVERSED))
        .then_some(style.bg)
        .flatten()
        .filter(|color| *color != Color::Reset)
    }

    /// Whether form fields paint their own `surface-field` band. Without one, as in
    /// `terminal-native` and Monochrome, a field draws its bracketed boundary instead.
    #[must_use]
    pub(crate) fn field_band(&self) -> bool {
        !matches!(self.styles.surface_field.bg, None | Some(Color::Reset))
            && self.styles.surface_field.bg != self.styles.surface_overlay.bg
    }

    /// The Shell supplies the observed reason; monochrome alone does not imply NO_COLOR.
    pub const fn with_no_color(mut self, no_color: bool) -> Self {
        self.no_color = no_color;
        self
    }

    /// Labels keys in `style`, the modifier style of the keyboard the client reads.
    #[must_use]
    pub(crate) const fn with_key_label_style(mut self, style: LabelStyle) -> Self {
        self.glyphs.key_label_style = style;
        self
    }

    pub(crate) const fn no_color(&self) -> bool {
        self.no_color
    }

    pub(crate) const fn color_level(&self) -> ColorLevel {
        self.color_level
    }

    /// Mixed-role controls keep one displayed background despite different content foregrounds.
    /// A reverse-video fallback would turn every token foreground into its own background patch.
    /// Pair that fallback with primary text on chrome, reversed, so ordinary text forms one band:
    /// host-relative in terminal-native and monochrome, as on the Tab strip.
    pub(crate) fn paired_pointer_surfaces(mut self) -> Self {
        let band = Style::new()
            .fg(self.styles.text_primary.fg.unwrap_or(Color::Reset))
            .bg(self.styles.surface_chrome.bg.unwrap_or(Color::Reset))
            .add_modifier(Modifier::REVERSED);
        for surface in [
            &mut self.styles.surface_hover,
            &mut self.styles.surface_pressed,
        ] {
            if surface.add_modifier.contains(Modifier::REVERSED) {
                *surface = band;
            }
        }
        self
    }

    /// Composes semantic content onto one base and its winning interaction surface.
    ///
    /// Surface fills and every surface modifier replace or augment the incoming background while
    /// semantic foregrounds and content modifiers remain intact. Host-relative current and
    /// provisional surfaces apply their paired foreground only to ordinary semantic text that has
    /// not received an explicit foreground override. Passing `None` preserves explicit or unknown
    /// content without guessing its meaning. A checked accent keeps its contrast pair beneath a
    /// modifier-only interaction surface.
    pub(crate) fn content_on_surface(
        &self,
        base: Role,
        interaction: Option<Role>,
        content_role: Option<Role>,
        mut content: Style,
    ) -> Style {
        debug_assert!(matches!(
            base,
            Role::SurfaceCanvas
                | Role::SurfaceChrome
                | Role::SurfaceStrip
                | Role::SurfaceOverlay
                | Role::SurfaceField
                | Role::SurfaceInactive
        ));
        debug_assert!(interaction.is_none_or(|role| matches!(
            role,
            Role::SurfaceHover
                | Role::SurfacePressed
                | Role::SurfaceSelection
                | Role::SurfaceCurrent
                | Role::SurfaceRelated
        )));
        // Muted text keeps its contrast only on a resting surface; on any fill it reads as
        // secondary text.
        let content_role = if content_role == Some(Role::TextMuted)
            && interaction.is_some()
            && content.fg == self.styles.text_muted.fg
        {
            content = content
                .remove_modifier(self.styles.text_muted.add_modifier)
                .patch(self.styles.text_secondary);
            Some(Role::TextSecondary)
        } else {
            content_role
        };
        let base_style = self.style(base);
        let interaction_style = interaction.map(|role| self.style(role));
        let content_foreground = content.fg;
        let preserve_checked_pair = content_role == Some(Role::AccentSelection)
            && interaction_style.and_then(|style| style.bg).is_none()
            && content.bg.is_some();
        let mut base_layer = base_style;
        // A surface foreground is a contrast pair, not a replacement for every semantic content
        // role. Pairing ordinary host-relative text is handled explicitly below.
        base_layer.fg = None;
        if preserve_checked_pair {
            // A checked glyph keeps its safe contrast pair until an interaction contributes a
            // concrete replacement fill. Modifier-only interaction still layers above the pair.
            base_layer.bg = None;
        }
        content = content.patch(base_layer);
        if let Some(mut layer) = interaction_style {
            layer.fg = None;
            content = content.patch(layer);
        }

        // Named truecolor and 256-color selection fills carry pre-adjusted semantic
        // foregrounds so hues stay legible on the selection fill without drawing a
        // separate black/white background box for `AccentDestructive`.
        if interaction == Some(Role::SurfaceSelection)
            && let Some(accents) = self.selection_accents
            && let Some(role) = content_role
            && content_foreground == self.style(role).fg
            && let Some(foreground) = accents.color(role)
        {
            content = content.fg(foreground);
        }

        // Preserve a destructive label's semantic foreground in reverse-video
        // bands and on low-contrast fills; terminal-native red rests unpaired on
        // the host default background. The contrast pair belongs
        // to the theme, not a renderer or a status role; surrounding pointer and
        // focus tracks retain their independent state. Monochrome keeps the
        // ordinary control resolver and explicit localized action wording.
        if content_role == Some(Role::AccentDestructive)
            && self.color_level != ColorLevel::Monochrome
        {
            content = destructive_content_pair(content, self.destructive_rest);
        }
        // Reverse video would turn an Agent or status hue into a block of its own color behind a
        // glyph drawn in the band's text color. The hue keeps its foreground on the same pair.
        if content_role.is_some_and(Role::is_state_hue)
            && self.color_level != ColorLevel::Monochrome
            && content.add_modifier.contains(Modifier::REVERSED)
        {
            content = contrast_pair(content);
        }

        let paired = match interaction {
            Some(Role::SurfaceCurrent | Role::SurfaceHover | Role::SurfacePressed) => {
                interaction_style.and_then(|style| style.fg)
            }
            Some(Role::SurfaceSelection) => self.style(Role::AccentSelection).fg,
            _ => None,
        };
        // `paired_pointer_surfaces` made hover and press one reverse band of primary text on
        // chrome. Whatever still reverses into it takes the band's foreground so the row shows one
        // background: ordinary and secondary text, resting accents, explicit colors and blanks
        // alike. Hues and destructive labels left the band for their contrast pair above. A host
        // may apply DIM before reverse video swaps the pair, so the band drops DIM rather than
        // give a token a darker background of its own.
        if matches!(interaction, Some(Role::SurfaceHover | Role::SurfacePressed))
            && let Some(foreground) = paired
        {
            if content.add_modifier.contains(Modifier::REVERSED) {
                content = content.fg(foreground).remove_modifier(Modifier::DIM);
            }
            return content;
        }
        // Monochrome's provisional selection is a reverse band as well; the same host order would
        // give secondary text a darker background of its own, so the band drops DIM.
        if interaction == Some(Role::SurfaceSelection)
            && interaction_style
                .is_some_and(|style| style.add_modifier.contains(Modifier::REVERSED))
            && content.add_modifier.contains(Modifier::DIM)
        {
            content = content.remove_modifier(Modifier::DIM);
        }
        // Host-relative Working and Idle glyphs follow the host foreground like body text; other
        // status and Agent roles keep their own hue.
        let ordinary = matches!(
            content_role,
            Some(
                Role::TextPrimary
                    | Role::TextSecondary
                    | Role::TextMuted
                    | Role::TextDisabled
                    | Role::HintKey
                    | Role::HintLabel
                    | Role::StatusWorking
                    | Role::StatusIdle
            )
        );
        // Disabled labels need the selection pair too: their resting foreground can collapse
        // into the selection fill after ANSI quantization. Availability still owns activation.
        // Pending status shares `TextSecondary` and pairs with `text_selection` on selection.
        let pair_selection_pending = content_role == Some(Role::StatusPending)
            && interaction == Some(Role::SurfaceSelection);
        if self.color_level != ColorLevel::Monochrome
            && (self.polarity.is_none() || interaction == Some(Role::SurfaceSelection))
            && (ordinary || pair_selection_pending)
            && let Some(role) = content_role
            && content_foreground == self.style(role).fg
            && let Some(foreground) = paired
            && foreground != Color::Reset
        {
            content = content.fg(foreground);
            if matches!(
                role,
                Role::TextSecondary
                    | Role::TextMuted
                    | Role::HintLabel
                    | Role::StatusPending
                    | Role::StatusIdle
            ) {
                content = content.remove_modifier(Modifier::DIM);
            }
        }
        content
    }

    /// Persistent context uses a neutral fill. Host-relative text needs an explicit
    /// foreground on that fill; named themes keep their primary/secondary hierarchy.
    pub(crate) fn current_context_style(&self, mut style: Style) -> Style {
        let surface = self.style(Role::SurfaceCurrent);
        if let Some(foreground) = surface.fg
            && (style.fg == self.styles.text_primary.fg
                || style.fg == self.styles.text_secondary.fg)
        {
            style = style.fg(foreground).remove_modifier(Modifier::DIM);
        }
        style
            .bg(self.color(Role::SurfaceCurrent))
            .add_modifier(surface.add_modifier)
    }

    /// Labeled actions are filled blocks wherever color paints them. Without color (Monochrome or
    /// NO_COLOR) they keep their brackets, and their keyboard focus stays on those brackets.
    pub(crate) const fn filled_actions(&self) -> bool {
        !self.no_color && !matches!(self.color_level, ColorLevel::Monochrome)
    }

    /// The key hint inside an action. Terminal-native destructive wording is red across the
    /// whole button, so its hint keeps that hue; every other theme and Monochrome keep the
    /// hint as supporting text.
    pub(crate) fn action_hint_role(&self, action: Role) -> Role {
        if action == Role::AccentDestructive
            && self.destructive_rest == DestructiveRest::HostRed
            && !self.no_color
            && self.color_level != ColorLevel::Monochrome
        {
            Role::AccentDestructive
        } else {
            Role::TextSecondary
        }
    }

    /// A surface whose current row is marked by its fill alone underlines that row where
    /// quantization collapses the fill onto chrome, as Monochrome does.
    pub(crate) fn underline_collapsed_current(mut self) -> Self {
        if self.styles.surface_current.bg == self.styles.surface_chrome.bg {
            self.styles.surface_current = self
                .styles
                .surface_current
                .add_modifier(Modifier::UNDERLINED);
        }
        self
    }

    /// Explicit user token styles remain data owned by the theme boundary.
    pub(crate) fn sidebar_token_style(
        &self,
        role: Role,
        token: orchbee_user_settings::sidebar_tokens::SidebarTokenStyle,
        current: bool,
        focused: bool,
    ) -> Style {
        let mut style = if current {
            self.current_context_style(self.style(role))
        } else {
            self.style(role)
        };
        if focused && !current {
            let surface = self.style(Role::AccentSelection);
            if matches!(
                role,
                Role::TextPrimary
                    | Role::TextSecondary
                    | Role::TextMuted
                    | Role::TextDisabled
                    | Role::StatusPending
                    | Role::HintKey
                    | Role::HintLabel
            ) && let Some(foreground) = surface.fg
            {
                style = style.fg(foreground).remove_modifier(Modifier::DIM);
            } else if let Some(accents) = self.selection_accents
                && let Some(foreground) = accents.color(role)
            {
                style = style.fg(foreground);
            }
            style = style
                .bg(self.color(Role::SurfaceSelection))
                .add_modifier(surface.add_modifier);
        }
        if let Some([r, g, b]) = token.fg {
            let color = quantize_color(Color::Rgb(r, g, b), self.color_level);
            style = style.fg(if color == Color::DarkGray {
                nearest_text_ansi16(r, g, b)
            } else {
                color
            });
        }
        for (enabled, modifier) in [(token.bold, Modifier::BOLD), (token.dim, Modifier::DIM)] {
            style = match enabled {
                Some(true) => style.add_modifier(modifier),
                Some(false) => style.remove_modifier(modifier),
                None => style,
            };
        }
        style
    }

    /// Workspace selection spans metadata as well as its identity. Named palettes
    /// keep secondary text muted; host-relative text retains the paired foreground.
    pub(crate) fn workspace_token_style(
        &self,
        role: Role,
        token: orchbee_user_settings::sidebar_tokens::SidebarTokenStyle,
        current: bool,
        focused: bool,
    ) -> Style {
        let mut style = self.sidebar_token_style(role, token, current, focused);
        if focused
            && !current
            && role == Role::TextSecondary
            && token.fg.is_none()
            && self.polarity.is_some()
        {
            style.fg = self.style(Role::TextSecondary).fg;
        }
        style
    }

    /// The role's color: the background for `surface-*` roles, the foreground
    /// for every other family. Interactive-surface renderers compose the full
    /// [`Style`] so reduced-color fallback modifiers are not discarded; this
    /// accessor only exposes a concrete fill when one exists.
    #[must_use]
    pub(crate) fn color(&self, role: Role) -> Color {
        let style = self.style(role);
        match role {
            Role::SurfaceCanvas
            | Role::SurfaceChrome
            | Role::SurfaceStrip
            | Role::SurfaceOverlay
            | Role::SurfaceField
            | Role::SurfaceHover
            | Role::SurfacePressed
            | Role::SurfaceSelection
            | Role::SurfaceCurrent
            | Role::SurfaceRelated
            | Role::SurfaceInactive
            | Role::SurfaceActionPrimary
            | Role::SurfaceActionPrimaryHover
            | Role::SurfaceActionPrimaryPressed
            | Role::SurfaceActionSecondary
            | Role::SurfaceActionSecondaryHover
            | Role::SurfaceActionSecondaryPressed => style.bg,
            _ => style.fg,
        }
        .unwrap_or(Color::Reset)
    }

    /// Default-marked cells follow the theme, including host-relative Reset.
    /// Frame defaults describe the retained program, not the Client's host.
    /// Explicit program colors bypass this mapping.
    pub(crate) fn terminal_defaults(&self) -> (Color, Color) {
        if self.terminal_color_source == TerminalColorSource::OuterHost {
            return (Color::Reset, Color::Reset);
        }
        self.terminal_colors.unwrap_or((
            self.color(Role::TextPrimary),
            self.color(Role::SurfaceCanvas),
        ))
    }

    /// Palette-coded cells use this Client's ANSI colors; Terminal colors preserves the outer
    /// terminal's index. Font weight, faint and inverse remain independent cell attributes.
    pub(crate) fn terminal_cell_color(&self, value: u32, default: Color) -> Color {
        if let Some(index) = orchbee_terminal_protocol::terminal_palette_index(value) {
            let color = self.palette.map_or(Color::Indexed(index), |theme| {
                let rgb = theme.ansi()[usize::from(index)].value();
                Color::Rgb(rgb.red, rgb.green, rgb.blue)
            });
            return quantize_color(color, self.color_level);
        }
        if value <= 0xffffff {
            Color::Rgb((value >> 16) as u8, (value >> 8) as u8, value as u8)
        } else {
            default
        }
    }

    /// ANSI colors follow the same named palette as tagged cells, or the observed outer terminal.
    pub(crate) fn terminal_query_palette(
        &self,
        outer: crate::host_appearance::HostColors,
    ) -> (Option<u32>, [Option<u32>; 16]) {
        self.palette.map_or((outer.cursor, outer.palette), |theme| {
            (
                Some(u32::from(theme.canvas().cursor.value())),
                theme.ansi().map(|color| Some(u32::from(color.value()))),
            )
        })
    }

    pub(crate) fn terminal_rgb_defaults(&self) -> Option<(u32, u32)> {
        if !self.terminal_defaults_known {
            return None;
        }
        if let Some(colors) = self.terminal_rgb_colors {
            return Some(colors);
        }
        let rgb = |color| match color {
            Color::Rgb(red, green, blue) => {
                Some((u32::from(red) << 16) | (u32::from(green) << 8) | u32::from(blue))
            }
            _ => None,
        };
        let (foreground, background) =
            if self.terminal_color_source == TerminalColorSource::OuterHost {
                self.terminal_colors?
            } else {
                self.terminal_defaults()
            };
        Some((rgb(foreground)?, rgb(background)?))
    }

    /// Theme takes the painted theme's canvas. Under Terminal colors, Theme and Host defer to the
    /// outer host's own defaults; with a named theme, Host does so only under System. Custom takes
    /// the custom pair. Unbound frame consumers can still resolve a deferred choice from their
    /// frame until the Client applies its captured outer-host colors.
    pub(crate) fn with_terminal_appearance(mut self, preferences: ColorPreferences<'_>) -> Self {
        use orchbee_workbench_protocol::{ApplicationAppearance, TerminalDisplayAppearance};
        let colors = match (preferences.terminal_display_theme, self.palette) {
            (TerminalDisplayAppearance::Theme, Some(theme)) => Some((
                u32::from(theme.canvas().foreground),
                u32::from(theme.canvas().background),
            )),
            (appearance, palette) => {
                orchbee_user_settings::terminal_colors::UserTerminalColors::resolve(
                    if palette.is_some() {
                        preferences.application_theme
                    } else {
                        ApplicationAppearance::System
                    },
                    appearance,
                    &orchbee_user_settings::terminal_colors::UserColorThemes::new(
                        preferences.light_theme.to_owned(),
                        preferences.dark_theme.to_owned(),
                    ),
                    preferences.custom_foreground,
                    preferences.custom_background,
                )
                .expect("validated appearance preferences")
                .map(orchbee_user_settings::terminal_colors::UserTerminalColors::rgb)
            }
        };
        self.terminal_color_source = if colors.is_none() {
            TerminalColorSource::RetainedFrame
        } else {
            TerminalColorSource::Palette
        };
        self.terminal_defaults_known = colors.is_some();
        self.terminal_colors = None;
        self.terminal_rgb_colors = None;
        if let Some((foreground, background)) = colors {
            self.set_terminal_colors(foreground, background);
        }
        self
    }

    pub(crate) fn with_host_terminal_colors(mut self, foreground: u32, background: u32) -> Self {
        if self.terminal_color_source == TerminalColorSource::RetainedFrame {
            self.set_terminal_colors(foreground, background);
            self.terminal_defaults_known = true;
        }
        self
    }

    /// A deferred terminal default takes the outer terminal's observed colors, never a retained
    /// child's launch colors. Named themes keep their painted surfaces; `terminal-native` already
    /// rests on the host defaults.
    pub(crate) fn with_outer_host_colors(
        mut self,
        colors: crate::host_appearance::HostColors,
    ) -> Self {
        if self.terminal_color_source == TerminalColorSource::RetainedFrame {
            self.terminal_color_source = TerminalColorSource::OuterHost;
            self.terminal_defaults_known =
                colors.foreground.is_some() && colors.background.is_some();
            self.terminal_rgb_colors = colors.foreground.zip(colors.background);
            self.terminal_colors =
                colors
                    .foreground
                    .zip(colors.background)
                    .map(|(foreground, background)| {
                        (
                            self.terminal_color(foreground),
                            self.terminal_color(background),
                        )
                    });
        }
        self
    }

    fn terminal_color(&self, value: u32) -> Color {
        quantize_color(
            Color::Rgb((value >> 16) as u8, (value >> 8) as u8, value as u8),
            self.color_level,
        )
    }

    fn set_terminal_colors(&mut self, foreground: u32, background: u32) {
        self.terminal_rgb_colors = Some((foreground, background));
        self.terminal_colors = Some((
            self.terminal_color(foreground),
            self.terminal_color(background),
        ));
    }

    /// Draws with what a text console's own font has: circles for the hexagons of an Agent's state, a
    /// root sign for the check mark, a chart's columns that end in halves of a cell, and plain signs for
    /// an eye and for another machine.
    #[must_use]
    pub(crate) const fn for_text_console(mut self) -> Self {
        self.glyphs.working_frames = &["●"];
        self.glyphs.agent_at_rest = "○";
        self.glyphs.checked_marker = "√";
        self.glyphs.workspace_remote = "=";
        self.glyphs.workspace_disconnected = "!";
        self.glyphs.bar_ends = &["▄"];
        self.glyphs.eye_open = "o";
        self.glyphs.eye_closed = "-";
        self
    }

    /// Swap the resolved glyph set (UTF-8 host or declared ASCII fallbacks).
    #[cfg(test)]
    #[must_use]
    pub(crate) fn with_glyphs(mut self, glyphs: GlyphSet) -> Self {
        self.glyphs = glyphs;
        self
    }

    /// Quantize every role value once at startup to the detected color level.
    /// `Reset` and named colors pass through color-capable levels; monochrome
    /// resets all colors. At `Ansi16` no `Rgb` or `Indexed` value remains.
    #[must_use]
    pub(crate) fn quantize(self, level: ColorLevel) -> Self {
        let mut styles = self.styles.map(|style| quantize_style(style, level));
        if level == ColorLevel::Ansi16 && self.polarity.is_some() {
            for (target, source) in [
                (&mut styles.text_primary, self.styles.text_primary),
                (&mut styles.text_secondary, self.styles.text_secondary),
                (&mut styles.text_muted, self.styles.text_muted),
                (&mut styles.text_disabled, self.styles.text_disabled),
                (&mut styles.text_inverse, self.styles.text_inverse),
                (&mut styles.accent_action, self.styles.accent_action),
                (
                    &mut styles.accent_destructive,
                    self.styles.accent_destructive,
                ),
                (&mut styles.accent_focus, self.styles.accent_focus),
                (&mut styles.accent_selection, self.styles.accent_selection),
                #[cfg(any(test, feature = "test-support"))]
                (&mut styles.accent_link, self.styles.accent_link),
                (&mut styles.status_success, self.styles.status_success),
                (&mut styles.status_warning, self.styles.status_warning),
                (&mut styles.status_error, self.styles.status_error),
                (&mut styles.status_info, self.styles.status_info),
                (&mut styles.status_pending, self.styles.status_pending),
                (&mut styles.status_working, self.styles.status_working),
                (&mut styles.status_idle, self.styles.status_idle),
                (&mut styles.agent_attention, self.styles.agent_attention),
                (&mut styles.agent_done, self.styles.agent_done),
                (&mut styles.agent_error, self.styles.agent_error),
                (&mut styles.surface_canvas, self.styles.surface_canvas),
                (&mut styles.surface_chrome, self.styles.surface_chrome),
                (&mut styles.surface_strip, self.styles.surface_strip),
                (&mut styles.surface_overlay, self.styles.surface_overlay),
                (&mut styles.surface_hover, self.styles.surface_hover),
                (&mut styles.surface_pressed, self.styles.surface_pressed),
                (&mut styles.surface_selection, self.styles.surface_selection),
                (&mut styles.surface_current, self.styles.surface_current),
                (&mut styles.surface_related, self.styles.surface_related),
                (&mut styles.surface_inactive, self.styles.surface_inactive),
                (&mut styles.hint_key, self.styles.hint_key),
                (&mut styles.hint_label, self.styles.hint_label),
            ] {
                if target.fg == Some(Color::DarkGray)
                    && let Some(Color::Rgb(r, g, b)) = source.fg
                {
                    *target = target.fg(nearest_text_ansi16(r, g, b));
                }
            }
            // A dark divider can collapse onto the painted background at 16 colors.
            // Keep the nearest eligible frame color rather than hiding a boundary.
            for (target, source) in [
                (&mut styles.frame_focused, self.styles.frame_focused),
                (&mut styles.frame_unfocused, self.styles.frame_unfocused),
                (&mut styles.frame_divider, self.styles.frame_divider),
            ] {
                if target.fg == styles.surface_canvas.bg
                    && let Some(Color::Rgb(r, g, b)) = source.fg
                {
                    *target = target.fg(nearest_visible_ansi16(r, g, b, styles.surface_canvas.bg));
                }
            }
            // Hierarchy guides live on chrome, which can quantize differently from the canvas.
            if styles.frame_guide.fg == styles.surface_chrome.bg
                && let Some(Color::Rgb(r, g, b)) = self.styles.frame_guide.fg
            {
                styles.frame_guide = styles.frame_guide.fg(nearest_visible_ansi16(
                    r,
                    g,
                    b,
                    styles.surface_chrome.bg,
                ));
            }
        }
        if level == ColorLevel::Monochrome
            || (matches!(level, ColorLevel::Ansi16 | ColorLevel::Ansi256)
                && interaction_surfaces_collapse(&styles))
        {
            styles.surface_hover = interaction_surface_fallback();
            styles.surface_pressed = interaction_surface_fallback();
        }
        // Filled actions are a reverse-video band at 16 colors, where no fill quantizes faithfully.
        if level == ColorLevel::Ansi16 {
            for fill in [
                &mut styles.surface_action_primary,
                &mut styles.surface_action_primary_hover,
                &mut styles.surface_action_primary_pressed,
                &mut styles.surface_action_secondary,
                &mut styles.surface_action_secondary_hover,
                &mut styles.surface_action_secondary_pressed,
            ] {
                *fill = interaction_surface_fallback();
            }
        }
        // A field band that quantizes onto its dialog, or any Monochrome fill, falls back to brackets.
        if level == ColorLevel::Monochrome || styles.surface_field.bg == styles.surface_overlay.bg {
            styles.surface_field = Style::new().bg(Color::Reset);
        }
        if matches!(level, ColorLevel::Ansi16 | ColorLevel::Monochrome) {
            let primary = styles.text_primary.fg;
            for secondary in [
                &mut styles.text_secondary,
                &mut styles.text_muted,
                &mut styles.text_disabled,
                &mut styles.status_idle,
                &mut styles.hint_label,
            ] {
                if secondary.fg == primary {
                    *secondary = secondary.add_modifier(Modifier::DIM);
                }
            }
        }
        if level == ColorLevel::Monochrome {
            styles.frame_focused = styles
                .frame_focused
                .add_modifier(Modifier::BOLD | Modifier::REVERSED);
            styles.accent_focus = styles
                .accent_focus
                .add_modifier(Modifier::BOLD | Modifier::UNDERLINED);
            styles.surface_selection = styles
                .surface_selection
                .fg(Color::Reset)
                .bg(Color::Reset)
                .add_modifier(Modifier::BOLD | Modifier::REVERSED);
            // Current identity owners that document bold add it themselves.
            styles.surface_current = styles.surface_current.add_modifier(Modifier::UNDERLINED);
            styles.accent_selection = styles
                .accent_selection
                .add_modifier(Modifier::BOLD | Modifier::REVERSED);
        }
        Self {
            styles,
            selection_accents: self
                .selection_accents
                .filter(|_| matches!(level, ColorLevel::Truecolor | ColorLevel::Ansi256))
                .map(|accents| accents.quantize(level)),
            tab_groups: self.tab_groups.quantize(level),
            data: self.data.quantize(level),
            machines: self.machines.map(|machines| machines.quantize(level)),
            color_level: level,
            terminal_colors: self.terminal_colors.map(|(foreground, background)| {
                (
                    quantize_color(foreground, level),
                    quantize_color(background, level),
                )
            }),
            ..self
        }
    }
}

/// Terminal-native and collapsed reduced-color interaction bands use the
/// resolver-owned reverse-video fallback. Components add pressed-label
/// emphasis separately; keeping it out of the surface style prevents an
/// entire row from becoming bold.
fn interaction_surface_fallback() -> Style {
    Style::new().add_modifier(Modifier::REVERSED)
}

/// A semantic foreground cannot be a readable foreground after reverse video
/// swaps its channels. Use one resolver-owned contrast pair on that content
/// band when a known fill cannot support the declared hue, or when the ambient
/// background is unknown. Terminal-native red is the host palette's own hue,
/// whose reference contrast on the host default admits it there unpaired.
fn destructive_content_pair(content: Style, rest: DestructiveRest) -> Style {
    let Some(foreground) = content.fg.and_then(sampled_color) else {
        return content;
    };
    if content.add_modifier.contains(Modifier::REVERSED) {
        return contrast_pair(content);
    }
    match content.bg.and_then(sampled_color) {
        Some(background) if color_contrast(foreground, background) >= 3.0 => content,
        None if rest == DestructiveRest::HostRed => content,
        _ => contrast_pair(content),
    }
}

/// Backs a known foreground with whichever of ANSI black or white contrasts more with it, in place
/// of reverse video. A host-relative foreground has no known hue and keeps its style.
fn contrast_pair(content: Style) -> Style {
    let Some(foreground) = content.fg.and_then(sampled_color) else {
        return content;
    };
    let background =
        if color_contrast(foreground, (0, 0, 0)) >= color_contrast(foreground, (255, 255, 255)) {
            Color::Black
        } else {
            Color::White
        };
    content.bg(background).remove_modifier(Modifier::REVERSED)
}

fn sampled_color(color: Color) -> Option<(u8, u8, u8)> {
    match color {
        Color::Reset => None,
        Color::Rgb(r, g, b) => Some((r, g, b)),
        Color::Indexed(index) => Some(INDEXED_SRGB[usize::from(index)]),
        color => ANSI16_SRGB
            .iter()
            .find(|(name, _)| *name == color)
            .map(|(_, rgb)| *rgb),
    }
}

/// Resolve a software block cursor against the cell's displayed background, independently of
/// the host's cursor palette. Unknown default colors invert the displayed host-default pair.
pub fn cursor_style(foreground: Color, background: Color, modifiers: Modifier) -> Style {
    let reversed = modifiers.contains(Modifier::REVERSED);
    let background = if reversed { foreground } else { background };
    let Some(rgb) = sampled_color(background) else {
        let defaults = Style::new().fg(Color::Reset).bg(Color::Reset);
        // A reversed default foreground is already the displayed background. In that case
        // the normal host background, rather than another reversal, supplies the cursor fill.
        return if reversed {
            defaults
        } else {
            defaults.add_modifier(Modifier::REVERSED)
        };
    };
    let dark = color_contrast(rgb, (0, 0, 0)) >= color_contrast(rgb, (255, 255, 255));
    let fill = match background {
        Color::Rgb(..) => {
            let channel = if dark { 0 } else { 255 };
            Color::Rgb(channel, channel, channel)
        }
        Color::Indexed(_) => Color::Indexed(if dark { 16 } else { 231 }),
        _ => {
            if dark {
                Color::Black
            } else {
                Color::White
            }
        }
    };
    Style::new().fg(background).bg(fill)
}

fn color_contrast(left: (u8, u8, u8), right: (u8, u8, u8)) -> f64 {
    let luminance = |(r, g, b): (u8, u8, u8)| {
        let channel = |value: u8| {
            let value = f64::from(value) / 255.0;
            if value <= 0.04045 {
                value / 12.92
            } else {
                ((value + 0.055) / 1.055).powf(2.4)
            }
        };
        0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    };
    let left = luminance(left);
    let right = luminance(right);
    (left.max(right) + 0.05) / (left.min(right) + 0.05)
}

fn interaction_surfaces_collapse(styles: &RoleStyles) -> bool {
    let hover = styles.surface_hover.bg;
    let pressed = styles.surface_pressed.bg;
    let non_interaction = [
        styles.surface_canvas.bg,
        styles.surface_chrome.bg,
        styles.surface_overlay.bg,
        styles.surface_selection.bg,
        styles.surface_current.bg,
        styles.surface_inactive.bg,
    ];
    hover == pressed
        || [hover, pressed]
            .into_iter()
            .any(|surface| surface.is_none() || non_interaction.contains(&surface))
}

fn nearest_visible_ansi16(r: u8, g: u8, b: u8, background: Option<Color>) -> Color {
    let target = srgb_to_lab(r, g, b);
    ANSI16_SRGB
        .iter()
        .filter(|(color, _)| Some(*color) != background)
        .min_by(|(_, left), (_, right)| {
            let distance = |&(r, g, b)| squared_distance(target, srgb_to_lab(r, g, b));
            distance(left).total_cmp(&distance(right))
        })
        .map(|(color, _)| *color)
        .expect("a painted background cannot exclude every ANSI frame color")
}
fn quantize_style(style: Style, level: ColorLevel) -> Style {
    let mut out = style;
    if let Some(fg) = style.fg {
        out = out.fg(quantize_color(fg, level));
    }
    if let Some(bg) = style.bg {
        out = out.bg(quantize_color(bg, level));
    }
    // `Style::underline_color` exists only under ratatui's `underline-color`
    // feature, which this crate does not enable; if it is ever enabled the
    // field must be quantized at the same level here.
    out
}
pub(crate) fn quantize_color(color: Color, level: ColorLevel) -> Color {
    match level {
        ColorLevel::Monochrome => Color::Reset,
        ColorLevel::Truecolor => color,
        ColorLevel::Ansi256 => match color {
            Color::Rgb(r, g, b) => Color::Indexed(nearest_indexed(r, g, b)),
            color => color,
        },
        ColorLevel::Ansi16 => match color {
            Color::Rgb(r, g, b) => nearest_ansi16(r, g, b),
            Color::Indexed(index) => {
                let (r, g, b) = INDEXED_SRGB[usize::from(index)];
                nearest_ansi16(r, g, b)
            }
            color => color,
        },
    }
}

fn nearest_ansi16(red: u8, green: u8, blue: u8) -> Color {
    let target = srgb_to_lab(red, green, blue);
    let mut nearest = Color::Black;
    let mut nearest_distance = f64::MAX;
    for (color, (r, g, b)) in ANSI16_SRGB {
        let lab = srgb_to_lab(r, g, b);
        let distance = squared_distance(target, lab);
        if distance < nearest_distance {
            nearest_distance = distance;
            nearest = color;
        }
    }
    nearest
}

/// Text excludes the bright-black palette entry before choosing the nearest eligible match.
fn nearest_text_ansi16(red: u8, green: u8, blue: u8) -> Color {
    let target = srgb_to_lab(red, green, blue);
    let mut nearest = Color::Black;
    let mut nearest_distance = f64::MAX;
    for (color, (r, g, b)) in ANSI16_SRGB {
        if color == Color::DarkGray {
            continue;
        }
        let distance = squared_distance(target, srgb_to_lab(r, g, b));
        if distance < nearest_distance {
            nearest_distance = distance;
            nearest = color;
        }
    }
    nearest
}
fn nearest_indexed(red: u8, green: u8, blue: u8) -> u8 {
    let target = srgb_to_lab(red, green, blue);
    let mut nearest = 0_u8;
    let mut nearest_distance = f64::MAX;
    for (index, (r, g, b)) in INDEXED_SRGB.iter().enumerate() {
        let lab = srgb_to_lab(*r, *g, *b);
        let distance = squared_distance(target, lab);
        if distance < nearest_distance {
            nearest_distance = distance;
            nearest = index as u8;
        }
    }
    nearest
}
fn squared_distance(a: (f64, f64, f64), b: (f64, f64, f64)) -> f64 {
    (a.0 - b.0).powi(2) + (a.1 - b.1).powi(2) + (a.2 - b.2).powi(2)
}

/// sRGB → CIELAB (D65) for nearest-perceptual-match quantization.
fn srgb_to_lab(red: u8, green: u8, blue: u8) -> (f64, f64, f64) {
    fn linear(component: u8) -> f64 {
        let value = f64::from(component) / 255.0;
        if value <= 0.04045 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    }
    let (r, g, b) = (linear(red), linear(green), linear(blue));
    let x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
    let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    fn cube_root(t: f64) -> f64 {
        let delta = 6.0 / 29.0;
        if t > delta * delta * delta {
            t.powf(1.0 / 3.0)
        } else {
            t / (3.0 * delta * delta) + 4.0 / 29.0
        }
    }
    let (fx, fy, fz) = (cube_root(x), cube_root(y), cube_root(z));
    (116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz))
}

/// Crate-internal `Theme` operations the application's tests drive.
#[cfg(any(test, feature = "test-support"))]
pub trait ThemeTestAccess {
    fn glyphs(&self) -> &GlyphSet;
    fn color(&self, role: Role) -> Color;
    fn with_terminal_preferences(
        self,
        values: &orchbee_workbench_protocol::UserSettingsValues,
    ) -> Self;
    /// The resolution of confirmed preferences on a host whose settled appearance is this one,
    /// before the Client applies its captured outer-host colors.
    fn for_preferences(
        values: &orchbee_workbench_protocol::UserSettingsValues,
        host: crate::host_appearance::HostAppearance,
        level: ColorLevel,
    ) -> Self;
    fn orchbee_light() -> Self;
    fn orchbee_dark() -> Self;
}

#[cfg(any(test, feature = "test-support"))]
impl ThemeTestAccess for Theme {
    fn glyphs(&self) -> &GlyphSet {
        &self.glyphs
    }
    fn color(&self, role: Role) -> Color {
        Theme::color(self, role)
    }
    fn with_terminal_preferences(
        self,
        values: &orchbee_workbench_protocol::UserSettingsValues,
    ) -> Self {
        self.with_terminal_appearance(ColorPreferences::from(values))
    }
    fn for_preferences(
        values: &orchbee_workbench_protocol::UserSettingsValues,
        host: crate::host_appearance::HostAppearance,
        level: ColorLevel,
    ) -> Self {
        Theme::resolve(
            ColorPreferences::from(values),
            Polarity::of_host(host),
            level,
        )
    }
    fn orchbee_light() -> Self {
        Theme::orchbee_light()
    }
    fn orchbee_dark() -> Self {
        Theme::orchbee_dark()
    }
}

/// Crate-internal `GlyphSet` glyphs the application's tests read.
#[cfg(any(test, feature = "test-support"))]
pub trait GlyphSetTestAccess {
    fn ellipsis(&self) -> &'static str;
    fn middle_dot(&self) -> &'static str;
    fn status_bullet(&self) -> &'static str;
    fn active_marker(&self) -> &'static str;
    fn navigation_marker(&self) -> &'static str;
}

#[cfg(any(test, feature = "test-support"))]
impl GlyphSetTestAccess for GlyphSet {
    fn ellipsis(&self) -> &'static str {
        self.ellipsis
    }
    fn middle_dot(&self) -> &'static str {
        self.middle_dot
    }
    fn status_bullet(&self) -> &'static str {
        self.status_bullet
    }
    fn active_marker(&self) -> &'static str {
        self.active_marker
    }
    fn navigation_marker(&self) -> &'static str {
        self.navigation_marker
    }
}

#[cfg(test)]
pub(crate) mod tests;
