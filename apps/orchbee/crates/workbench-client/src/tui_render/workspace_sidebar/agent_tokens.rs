//! Pure projection of the already-fenced Agent row: one fixed line. No I/O or Agent authority.
use super::{
    Line, Modifier, ProjectedSidebarLines, Role, Span, Theme, display_label, display_width,
    full_name, truncate_display,
};

/// A cut default title keeps at least this many cells before its ellipsis beside the provider.
const MINIMUM_TITLE_CELLS: usize = 3;

/// The separator between an Agent's identity title and its provider.
fn identity_separator(theme: &Theme) -> String {
    format!(" {} ", theme.glyphs.middle_dot)
}

/// The whole name an Agent row shows: its identity title, the separator, then its provider; the
/// provider alone without an identity title. A folded Workspace's roster names Agents the same way.
pub(super) fn identity_label(agent: &crate::machine_agents::Row, theme: &Theme) -> String {
    let provider = display_label(agent.provider());
    match agent.identity_title() {
        Some(title) => format!("{title}{}{provider}", identity_separator(theme)),
        None => provider,
    }
}

/// The default row: what names the Agent, then its provider in quieter text, or the provider
/// alone; its leading glyph and pointer tooltip carry state. Within `width` the title gives way
/// first, so the provider stays whole while the title keeps its first few cells; narrower still,
/// the title alone tells sibling Agents apart. The current Agent's title is bold primary text;
/// every other row is muted, as the row takes no current fill.
pub(in crate::tui_render) fn default_row(
    agent: &crate::machine_agents::Row,
    width: usize,
    theme: &Theme,
    current: bool,
) -> ProjectedSidebarLines {
    let style = |role| theme.sidebar_token_style(role, Default::default(), false, false);
    let (title_style, quiet) = if current {
        (
            style(Role::TextPrimary).add_modifier(Modifier::BOLD),
            style(Role::TextSecondary),
        )
    } else {
        (style(Role::TextMuted), style(Role::TextMuted))
    };
    let provider = display_label(agent.provider());
    let Some(title) = agent.identity_title() else {
        return ProjectedSidebarLines::new(vec![Line::from(Span::styled(
            provider.clone(),
            title_style,
        ))])
        .with_names(vec![(0, full_name(provider))]);
    };
    let separator = identity_separator(theme);
    let whole = identity_label(agent, theme);
    let ellipsis = theme.glyphs.ellipsis;
    let trailing = display_width(&separator) + display_width(&provider);
    let kept = display_width(&title).min(MINIMUM_TITLE_CELLS + display_width(ellipsis));
    let spans = if width >= trailing + kept {
        vec![
            Span::styled(
                truncate_display(&title, width - trailing, ellipsis),
                title_style,
            ),
            Span::styled(separator, quiet),
            Span::styled(provider, quiet),
        ]
    } else {
        vec![Span::styled(title, title_style)]
    };
    ProjectedSidebarLines::new(vec![Line::from(spans)]).with_names(vec![(0, full_name(whole))])
}

/// A pointed noncurrent Agent row's title, the first span of its line, rises to primary text.
pub(in crate::tui_render) fn raise_title(lines: &mut [Line<'static>], theme: &Theme) {
    if let Some(title) = lines.first_mut().and_then(|line| line.spans.first_mut()) {
        title.style =
            theme.sidebar_token_style(Role::TextPrimary, Default::default(), false, false);
    }
}
