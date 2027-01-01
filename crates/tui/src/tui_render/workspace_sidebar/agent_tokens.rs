//! Pure projection of the already-fenced Agent row: one fixed line, and the card that says what the
//! line leaves out. No I/O or Agent authority.
use super::{
    Line, Modifier, ProjectedSidebarLines, Role, Span, Theme, display_label, display_width,
    truncate_display,
};
use crate::client_view::sidebar_rows::{RowEnd, SidebarRows};
use crate::localization::Locale;
use crate::machine_agents::Row;
use crate::tui_hit_map::AgentCard;
use crate::tui_render::machine_marks::Mark;

/// A cut title keeps at least this many cells before its ellipsis beside the row's end, which three
/// wide characters take.
const MINIMUM_TITLE_CELLS: usize = 6;
/// Blank cells between the title and the row's end.
const END_GAP: usize = 2;

/// What one Agent's row can show at its end beside its title.
#[derive(Default)]
pub(in crate::tui_render) struct End {
    shown: RowEnd,
    /// How long the Agent has been in a state worth timing; none for the first minute.
    lasted: Option<String>,
    timed: bool,
    connected: bool,
}

impl End {
    /// `connected` says whether the Agent's own machine answers: what one that does not answer last
    /// showed is not running on.
    pub(in crate::tui_render) fn of(rows: &SidebarRows, agent: &Row, connected: bool) -> Self {
        let since = agent.since.filter(|_| connected && agent.timed());
        Self {
            shown: rows.end(),
            lasted: rows.lasted(since),
            timed: since.is_some(),
            connected,
        }
    }

    /// What the row writes there by the person's choice, the whole first, then what is left once
    /// the time gives way: the time, then the shortest name for the Agent. A row that its product
    /// names already does not name it again.
    fn texts(&self, agent: &Row) -> Vec<String> {
        let time = self.lasted.clone().filter(|_| self.shown.time);
        let name = (self.shown.agent && agent.identity_title().is_some())
            .then(|| display_label(agent.short_provider()));
        match (time, name) {
            (Some(time), Some(name)) => vec![format!("{time} {name}"), name],
            (time, name) => time.into_iter().chain(name).collect(),
        }
    }
}

/// What names the Agent: its identity title, else its product.
fn title(agent: &Row) -> String {
    agent
        .identity_title()
        .unwrap_or_else(|| display_label(agent.provider()))
}

/// The default row: what names the Agent, over the whole line unless the person has rows show more
/// at their end; its leading glyph carries state. Within `width` the title gives way first, but what
/// stands at the end goes before the title loses its first few cells, which tell sibling Agents
/// apart. The current Agent's title is bold primary text; every other row is muted, as the row takes
/// no current fill. A `mark` follows what names the Agent and gives way before it.
pub(in crate::tui_render) fn default_row(
    agent: &Row,
    mark: Option<&Mark>,
    end: &End,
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
    let title = title(agent);
    let ellipsis = theme.glyphs.ellipsis;
    let kept = display_width(&title).min(MINIMUM_TITLE_CELLS + display_width(ellipsis));
    let end = end
        .texts(agent)
        .into_iter()
        .find(|end| kept + END_GAP + display_width(end) <= width);
    let room = width - end.as_deref().map_or(0, |end| END_GAP + display_width(end));
    let (cells, mark_cells) =
        mark.map_or((room, 0), |mark| mark.split(display_width(&title), room));
    let mut spans = vec![Span::styled(
        truncate_display(&title, cells, ellipsis),
        title_style,
    )];
    if let Some(mark) = mark {
        spans.extend(mark.spans(mark_cells, title_style, None, theme));
    }
    ProjectedSidebarLines::new(vec![Line::from(spans)])
        .with_end(end.map(|end| Line::styled(end, quiet)))
}

/// What the card of this row says: the whole of what names the Agent, its state in words, and the
/// whole name of its product.
pub(super) fn card(agent: &Row, mark: Option<&Mark>, end: End, locale: Locale) -> AgentCard {
    let state_word = agent
        .state_label()
        .map(display_label)
        .filter(|label| !label.is_empty())
        .unwrap_or_else(|| {
            locale
                .machine_picker_text(agent.state_word_key())
                .to_owned()
        });
    AgentCard {
        title: format!(
            "{}{}",
            title(agent),
            mark.map(Mark::text).unwrap_or_default()
        ),
        state: agent.display_state(),
        state_word,
        timed: end.timed,
        lasted: end.lasted,
        connected: end.connected,
        product: display_label(agent.provider()),
        end: end.shown,
    }
}

/// A pointed noncurrent Agent row's title, the first span of its line, rises to primary text.
pub(in crate::tui_render) fn raise_title(lines: &mut [Line<'static>], theme: &Theme) {
    if let Some(title) = lines.first_mut().and_then(|line| line.spans.first_mut()) {
        title.style =
            theme.sidebar_token_style(Role::TextPrimary, Default::default(), false, false);
    }
}
