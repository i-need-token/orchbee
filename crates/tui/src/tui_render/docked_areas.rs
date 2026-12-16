//! The current Workspace's Areas of Tabs side by side: the separator lines between them, and the
//! names of the Areas a window too small for all of them folds, at the start of the layout's top
//! row. A press on a name shows that Area over the layout; on the name of the one shown there, it
//! folds that Area again.

use std::collections::BTreeSet;

use ratatui::{
    Frame,
    layout::Rect,
    style::Modifier,
    text::{Line, Span},
};

use crate::machine_picker::TabAgent;
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{
    FloatingAreaControl, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget,
    PrimaryContract,
};
use crate::tui_layout::AreaSeparator;
use crate::tui_theme::{Role, Theme};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;

/// The longest label a folded Area's name keeps before its ellipsis.
const NAME_LIMIT: usize = 16;

/// The line where a separator drag would put the separator, in the bold focus color.
pub fn render_area_separator_preview(
    frame: &mut Frame<'_>,
    drag: &crate::tui_layout::AreaSeparatorDrag,
    theme: &Theme,
) {
    if !drag.moved() {
        return;
    }
    let line = drag.preview.intersection(frame.area());
    let style = theme
        .style(Role::FrameFocused)
        .add_modifier(ratatui::style::Modifier::BOLD);
    let glyph = match (drag.target.orientation, theme.glyphs.ellipsis == "..") {
        (orchbee_workbench_protocol::PanelOrientation::Horizontal, true) => "|",
        (orchbee_workbench_protocol::PanelOrientation::Vertical, true) => "-",
        (orchbee_workbench_protocol::PanelOrientation::Horizontal, false) => "│",
        (orchbee_workbench_protocol::PanelOrientation::Vertical, false) => "─",
    };
    for y in line.y..line.bottom() {
        for x in line.x..line.right() {
            frame.buffer_mut().set_string(x, y, glyph, style);
        }
    }
}

/// Paints the lines between Areas side by side, joined where they meet.
pub(super) fn paint_separators(frame: &mut Frame<'_>, separators: &[AreaSeparator], theme: &Theme) {
    let mut cells = BTreeSet::new();
    for separator in separators {
        let area = separator.area.intersection(frame.area());
        for y in area.y..area.bottom() {
            for x in area.x..area.right() {
                cells.insert((x, y));
            }
        }
    }
    let ascii = theme.glyphs.ellipsis == "..";
    let style = theme.style(Role::FrameDivider);
    for &(x, y) in &cells {
        let up = y > 0 && cells.contains(&(x, y - 1));
        let down = cells.contains(&(x, y.saturating_add(1)));
        let left = x > 0 && cells.contains(&(x - 1, y));
        let right = cells.contains(&(x.saturating_add(1), y));
        let glyph = if ascii {
            if (up || down) && (left || right) {
                '+'
            } else if left || right {
                '-'
            } else {
                '|'
            }
        } else {
            crate::tui_layout::divider_glyph(up, down, left, right)
        };
        frame
            .buffer_mut()
            .set_string(x, y, glyph.to_string(), style);
    }
}

/// The name of one folded Area of Tabs: its shown Tab's.
pub(super) struct FoldedName {
    pub(super) label: String,
    pub(super) agent: Option<TabAgent>,
    /// The Area shows over the layout now.
    pub(super) shown: bool,
    /// The Area a press on the name shows: this one, or, while it shows, the one the layout keeps.
    pub(super) target: WorkbenchTerminalContextId,
}

/// Where each name of `names` stands from the start of `row`, in half its width at most, and how
/// many cells they take with the gap after them.
pub(super) fn place_folded_names(
    row: Rect,
    names: &[FoldedName],
    theme: &Theme,
) -> (Vec<Rect>, u16) {
    if names.is_empty() || row.width < 8 || row.height == 0 {
        return (Vec::new(), 0);
    }
    let limit = row.x.saturating_add(row.width / 2);
    let mut cells = Vec::new();
    let mut x = row.x;
    for name in names {
        let width = name_text(name, names.len(), row, theme)
            .iter()
            .map(|(text, _)| display_width(text))
            .sum::<usize>();
        let Ok(width) = u16::try_from(width) else {
            break;
        };
        if !cells.is_empty() && x.saturating_add(width) > limit {
            break;
        }
        cells.push(Rect::new(x, row.y, width.min(row.right() - x), 1));
        x = x.saturating_add(width + 1).min(row.right());
    }
    (cells, x - row.x)
}

/// Paints the names `names` at the cells [`place_folded_names`] gave them.
pub(super) fn paint_folded_names(
    frame: &mut Frame<'_>,
    row: Rect,
    (names, cells): (&[FoldedName], &[Rect]),
    (theme, working_frame): (&Theme, usize),
    hits: &mut HitMapBuilder,
) {
    for (name, cells) in names.iter().zip(cells) {
        let text = if name.shown {
            theme.content_on_surface(
                Role::SurfaceStrip,
                Some(Role::SurfaceCurrent),
                Some(Role::TextPrimary),
                theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD),
            )
        } else {
            theme.content_on_surface(
                Role::SurfaceStrip,
                None,
                Some(Role::TextSecondary),
                theme.style(Role::TextSecondary),
            )
        };
        let spans: Vec<Span<'_>> = name_text(name, names.len(), row, theme)
            .into_iter()
            .map(|(piece, glyph)| match (glyph, name.agent) {
                (true, Some(agent)) => Span::styled(
                    piece,
                    text.patch(theme.agent_style(agent.state, working_frame)),
                ),
                _ => Span::styled(piece, text),
            })
            .collect();
        frame
            .buffer_mut()
            .set_line(cells.x, cells.y, &Line::from(spans), cells.width);
        hits.record_interaction(
            HitLayer::Foreground,
            *cells,
            *cells,
            InteractionTarget::FloatingArea(FloatingAreaControl::Restore(name.target.clone())),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
    }
}

/// The pieces of `name`'s text, each with whether it is the Agent glyph.
fn name_text(name: &FoldedName, count: usize, row: Rect, theme: &Theme) -> Vec<(String, bool)> {
    let ascii = theme.glyphs.ellipsis == "..";
    let (open, close) = if ascii {
        ("<", ">")
    } else {
        ("\u{2039}", "\u{203a}")
    };
    let label_cells = (usize::from(row.width / 2) / count)
        .saturating_sub(5)
        .clamp(1, NAME_LIMIT);
    let label = truncate_display(
        &sanitize_terminal_text(&name.label),
        label_cells,
        theme.glyphs.ellipsis,
    );
    let mut pieces = vec![(open.to_owned(), false), (label, false)];
    if let Some(agent) = name.agent {
        pieces.push((" ".to_owned(), false));
        pieces.push((theme.agent_glyph(agent.state).to_owned(), true));
    }
    pieces.push((close.to_owned(), false));
    pieces
}
