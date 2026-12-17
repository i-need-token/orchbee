//! What a drag of a Panel's title shows over the frame: the dragged title tinted as a dragged Tab,
//! the sidebar Workspace row it rests on in the focus color, the place at the layout's top right
//! that floats the Panel, the cells a release would take outlined in the focus color with what it
//! does inside, the boundary among the Tabs it inserts at, and the status line saying what a
//! release does.

use ratatui::{
    Frame,
    layout::Rect,
    style::{Modifier, Style},
    widgets::{Block, Borders, Clear, Paragraph},
};

use crate::localization::{ContentDropHint, ContentDropLabel, Locale};
use crate::terminal_text::{display_width, truncate_display};
use crate::tui_hit_map::{ContentDragPreview, PanelDrop};
use crate::tui_theme::{Role, Theme};

/// One Panel of the shown Tab as the frame painted it for drops, with its cells: its title line,
/// its body and its frame.
pub(super) fn panel_drop(
    panel: &crate::workbench_projection::ClientPanel,
    (header, body, frame): (Option<Rect>, Rect, Rect),
) -> PanelDrop {
    PanelDrop {
        panel: panel.panel_id().clone(),
        header,
        body,
        frame,
    }
}

/// The place at `layout`'s top right that floats what a drag carries, where it fits beside the
/// layout's other cells.
pub(super) fn float_place(layout: Rect, locale: Locale) -> Option<Rect> {
    let label = display_width(&locale.content_drop_label(&ContentDropLabel::Float));
    let width = u16::try_from(label + 4).ok()?;
    (layout.width >= width.saturating_add(2) && layout.height >= 6)
        .then(|| Rect::new(layout.right() - width - 1, layout.y, width, 3))
}

pub fn render_content_drag_preview(
    frame: &mut Frame<'_>,
    preview: &ContentDragPreview,
    locale: Locale,
    theme: &Theme,
) {
    let area = frame.area();
    for rect in &preview.grabbed {
        frame.buffer_mut().set_style(
            rect.intersection(area),
            theme
                .style(Role::SurfaceSelection)
                .add_modifier(Modifier::UNDERLINED),
        );
    }
    let focus = theme.style(Role::FrameFocused).add_modifier(Modifier::BOLD);
    if let Some(row) = preview.row.map(|row| row.intersection(area)) {
        frame.buffer_mut().set_style(
            row,
            theme
                .style(Role::SurfaceSelection)
                .patch(theme.style(Role::AccentFocus))
                .add_modifier(Modifier::BOLD),
        );
    }
    if let Some((place, lit)) = preview.float {
        let place = place.intersection(area);
        frame.render_widget(Clear, place);
        frame.render_widget(
            Block::new()
                .borders(Borders::ALL)
                .border_type(theme.corners)
                .style(theme.style(Role::SurfaceOverlay))
                .border_style(if lit {
                    focus
                } else {
                    theme.style(Role::FrameUnfocused)
                }),
            place,
        );
        let text = if lit {
            theme.style(Role::AccentFocus).add_modifier(Modifier::BOLD)
        } else {
            theme.style(Role::TextPrimary)
        };
        label(
            frame,
            place,
            &locale.content_drop_label(&ContentDropLabel::Float),
            theme.style(Role::SurfaceOverlay).patch(text),
            theme,
        );
    }
    if let Some(outline) = preview.outline.map(|outline| outline.intersection(area))
        && !outline.is_empty()
    {
        paint_outline(frame, outline, focus, theme);
        if let Some(divide) = preview.divide.map(|divide| divide.intersection(area)) {
            let vertical = divide.width == 1;
            let glyph = line_glyph(theme, [vertical, vertical, !vertical, !vertical]);
            for y in divide.y..divide.bottom() {
                for x in divide.x..divide.right() {
                    frame.buffer_mut()[(x, y)].set_char(glyph).set_style(focus);
                }
            }
        }
        if let ContentDropHint::Lands(landing) = &preview.hint {
            label(
                frame,
                outline,
                &locale.content_drop_label(landing),
                theme
                    .style(Role::SurfaceCanvas)
                    .patch(theme.style(Role::AccentFocus))
                    .add_modifier(Modifier::BOLD),
                theme,
            );
        }
    }
    if let Some((x, y)) = preview.marker
        && area.contains((x, y).into())
    {
        frame.render_widget(
            Paragraph::new(theme.glyphs.scrollbar_track).style(
                theme
                    .style(Role::TextPrimary)
                    .add_modifier(Modifier::BOLD | Modifier::UNDERLINED),
            ),
            Rect::new(x, y, 1, 1),
        );
    }
    if area.height > 0 {
        frame.render_widget(
            Paragraph::new(truncate_display(
                &locale.content_drop_hint(&preview.hint),
                usize::from(area.width),
                theme.glyphs.ellipsis,
            ))
            .style(
                theme
                    .style(Role::SurfaceSelection)
                    .patch(theme.style(Role::TextPrimary)),
            ),
            Rect::new(area.x, area.bottom() - 1, area.width, 1),
        );
    }
}

/// Restyles the edge cells of `outline` in the focus color, keeping what a cell holds, such as a
/// frame's line or a title, and drawing the line on a cell that holds nothing.
pub(super) fn paint_outline(frame: &mut Frame<'_>, outline: Rect, focus: Style, theme: &Theme) {
    let (left, top) = (outline.x, outline.y);
    let (right, bottom) = (outline.right() - 1, outline.bottom() - 1);
    let edge = (top..=bottom)
        .flat_map(|y| [(left, y), (right, y)])
        .chain((left..=right).flat_map(|x| [(x, top), (x, bottom)]));
    for (x, y) in edge {
        let cell = &mut frame.buffer_mut()[(x, y)];
        if cell.symbol().trim().is_empty() {
            // Which neighbours along the outline the line runs to.
            let side = x == left || x == right;
            let end = y == top || y == bottom;
            cell.set_char(line_glyph(
                theme,
                [
                    side && y > top,
                    side && y < bottom,
                    end && x > left,
                    end && x < right,
                ],
            ));
        }
        cell.set_style(focus);
    }
}

/// The line cell that runs to its neighbours `[up, down, left, right]`.
fn line_glyph(theme: &Theme, [up, down, left, right]: [bool; 4]) -> char {
    match theme.glyphs.mode() {
        crate::tui_theme::GlyphMode::Unicode => {
            crate::tui_layout::divider_glyph(up, down, left, right)
        }
        #[cfg(any(test, feature = "test-support"))]
        crate::tui_theme::GlyphMode::Simplified => {
            if (up || down) && (left || right) {
                '+'
            } else if up || down {
                '|'
            } else {
                '-'
            }
        }
    }
}

/// Writes `text`, padded by a cell on each side, centered on `area`'s middle row inside its border.
fn label(frame: &mut Frame<'_>, area: Rect, text: &str, style: Style, theme: &Theme) {
    let inner = if area.width > 2 && area.height > 2 {
        Rect::new(area.x + 1, area.y + 1, area.width - 2, area.height - 2)
    } else {
        area
    };
    if inner.is_empty() {
        return;
    }
    let shown = truncate_display(
        &format!(" {text} "),
        usize::from(inner.width),
        theme.glyphs.ellipsis,
    );
    let width = u16::try_from(display_width(&shown))
        .unwrap_or(u16::MAX)
        .min(inner.width);
    let x = inner.x + (inner.width - width) / 2;
    let y = inner.y + inner.height / 2;
    frame
        .buffer_mut()
        .set_stringn(x, y, &shown, usize::from(width), style);
}
