//! The lines between the current Workspace's Areas of Tabs side by side.

use std::collections::BTreeSet;

use ratatui::{Frame, style::Modifier};

use crate::tui_layout::AreaSeparator;
use crate::tui_theme::{Role, Theme};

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
    let style = theme.style(Role::FrameFocused).add_modifier(Modifier::BOLD);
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
