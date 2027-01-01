//! Lays out and paints the open pointer tooltip: the menu's frame without a heading, wholly below
//! or above its target from the pointer's column, never over its target, the pointer or the
//! floating status. The pointer layer decides when one is open; feature painters supply content.

use ratatui::{
    Frame,
    layout::Rect,
    style::Style,
    text::{Line, Span},
    widgets::{Clear, Padding},
};

use crate::{
    client_view::{ClientAction, ClientView, PrefixAction},
    localization::Locale,
    terminal_text::{display_width, line_display_width, truncate_display},
    tui_hit_map::{OpenTooltip, TooltipContent},
    tui_theme::{Role, Theme},
};

/// Text never grows wider than this many cells.
const TEXT_WIDTH: usize = 40;
/// Text never takes more than this many lines.
const TEXT_LINES: usize = 2;
/// Narrower room says too little to be worth covering the screen.
const MINIMUM_TEXT_WIDTH: usize = 8;
/// Border and padding cells beside the text, both sides together.
pub(super) const FRAME_COLUMNS: usize = 4;
/// Border rows above and below the text.
pub(super) const FRAME_ROWS: usize = 2;
/// An action's key stands this far after its label, with no separator glyph.
const KEY_GAP: &str = "  ";
/// A Tab group's tooltip names at most this many members, as the GUI's group card does.
const GROUP_MEMBER_LINES: usize = 5;

/// The first key the binding table shows now for a Client action, in the theme's key glyphs.
pub(super) fn action_key(view: &ClientView, action: ClientAction, theme: &Theme) -> Option<String> {
    binding_key(view, PrefixAction::Client(action), theme)
}

/// [`action_key`] for a binding whose member owns its effect, such as the sidebar toggle.
pub(super) fn binding_key(
    view: &ClientView,
    action: PrefixAction,
    theme: &Theme,
) -> Option<String> {
    view.bindings()
        .action_labels_with_glyphs(action, theme.glyphs.key_labels())
        .into_iter()
        .next()
}

/// The cells a line of text may take on `screen`, or nothing where it has room for too little.
pub(super) fn room(screen: Rect) -> Option<usize> {
    let room = TEXT_WIDTH.min(usize::from(screen.width).saturating_sub(FRAME_COLUMNS));
    (room >= MINIMUM_TEXT_WIDTH).then_some(room)
}

/// Paints `tooltip` on the whole screen and returns the box it covers, or nothing when it fits
/// neither below nor above its target clear of `avoid`.
pub(super) fn paint(
    frame: &mut Frame<'_>,
    tooltip: &OpenTooltip,
    avoid: &[Rect],
    theme: &Theme,
) -> Option<Rect> {
    let area = frame.area();
    let lines = lines(&tooltip.content, room(area)?, theme);
    let width = lines.iter().map(line_display_width).max()? + FRAME_COLUMNS;
    let size = (
        u16::try_from(width).ok()?,
        u16::try_from(lines.len() + FRAME_ROWS).ok()?,
    );
    let area_box = place(area, tooltip.target, tooltip.pointer, size, avoid)?;
    super::clear_crossing_wide_cells(frame, area_box);
    frame.render_widget(Clear, area_box);
    frame.render_widget(
        super::overlay_surface(theme, Padding::horizontal(1)),
        area_box,
    );
    let text_width = area_box.width.saturating_sub(4);
    for (row, line) in (area_box.y + 1..).zip(&lines) {
        frame
            .buffer_mut()
            .set_line(area_box.x + 2, row, line, text_width);
    }
    Some(area_box)
}

/// Wholly below the target's last row, else wholly above its first; from the pointer's column,
/// shifted left to stay on screen; clear of the target, the pointer and `avoid`.
pub(super) fn place(
    area: Rect,
    target: Rect,
    pointer: (u16, u16),
    (width, height): (u16, u16),
    avoid: &[Rect],
) -> Option<Rect> {
    if width > area.width || height > area.height {
        return None;
    }
    let x = pointer.0.min(area.right() - width).max(area.x);
    let keep = [target, Rect::new(pointer.0, pointer.1, 1, 1)];
    let fits = |candidate: &Rect| {
        candidate.y >= area.y
            && candidate.bottom() <= area.bottom()
            && !keep
                .iter()
                .chain(avoid)
                .any(|kept| kept.intersects(*candidate))
    };
    [Some(target.bottom()), target.y.checked_sub(height)]
        .into_iter()
        .flatten()
        .map(|y| Rect::new(x, y, width, height))
        .find(fits)
}

fn lines(content: &TooltipContent, room: usize, theme: &Theme) -> Vec<Line<'static>> {
    let on_box = |role: Role, style: Style| {
        theme.content_on_surface(Role::SurfaceOverlay, None, Some(role), style)
    };
    match content {
        TooltipContent::Action { label, key } => {
            // The label truncates; the key stays whole.
            let key_width = key
                .as_deref()
                .map_or(0, |key| display_width(KEY_GAP) + display_width(key));
            let mut spans = vec![Span::styled(
                truncate_display(label, room.saturating_sub(key_width), theme.glyphs.ellipsis),
                on_box(Role::TextPrimary, theme.style(Role::TextPrimary)),
            )];
            if let Some(key) = key {
                spans.push(Span::raw(KEY_GAP));
                spans.push(Span::styled(
                    key.clone(),
                    on_box(Role::HintKey, theme.style(Role::HintKey)),
                ));
            }
            vec![Line::from(spans)]
        }
        TooltipContent::Effect { text } | TooltipContent::Describe { text } => {
            text_lines(text, room, TEXT_LINES, theme)
                .into_iter()
                .map(|line| {
                    Line::from(Span::styled(
                        line,
                        on_box(Role::TextPrimary, theme.style(Role::TextPrimary)),
                    ))
                })
                .collect()
        }
        TooltipContent::Members { title, names, more } => {
            let ellipsis = theme.glyphs.ellipsis;
            let mut lines = vec![Line::from(Span::styled(
                truncate_display(title, room, ellipsis),
                on_box(Role::TextPrimary, theme.style(Role::TextPrimary)),
            ))];
            lines.extend(names.iter().map(|name| {
                Line::from(Span::styled(
                    truncate_display(name, room, ellipsis),
                    on_box(Role::TextSecondary, theme.style(Role::TextSecondary)),
                ))
            }));
            lines.extend(more.iter().map(|more| {
                Line::from(Span::styled(
                    truncate_display(more, room, ellipsis),
                    on_box(Role::TextSecondary, theme.style(Role::TextSecondary)),
                ))
            }));
            lines
        }
        // An Agent's card has its own painter.
        TooltipContent::Agent(_) => Vec::new(),
    }
}

/// A Tab group's tooltip: its name, then up to [`GROUP_MEMBER_LINES`] member names, then how many
/// more it leaves out.
pub(super) fn members(
    title: &str,
    names: impl IntoIterator<Item = String>,
    locale: Locale,
) -> TooltipContent {
    let names: Vec<String> = names.into_iter().collect();
    let more = names.len().saturating_sub(GROUP_MEMBER_LINES);
    TooltipContent::Members {
        title: title.to_owned(),
        names: names.into_iter().take(GROUP_MEMBER_LINES).collect(),
        more: (more > 0).then(|| locale.tooltip_more_members(more)),
    }
}

/// A text's lines within `count`; whatever is left out ends the last line with the ellipsis.
pub(super) fn text_lines(text: &str, room: usize, count: usize, theme: &Theme) -> Vec<String> {
    let strings = |lines: Vec<(usize, String)>| lines.into_iter().map(|(_, line)| line).collect();
    let lines = wrap(text, room);
    if lines.len() <= count {
        return strings(lines);
    }
    let ellipsis = theme.glyphs.ellipsis;
    let Some(last) = count.checked_sub(1) else {
        return Vec::new();
    };
    // The last line holds the rest of the source text, not a re-join of its wrapped lines.
    let rest = &text[lines[last].0..];
    let mut cut: Vec<String> = strings(lines).into_iter().take(last).collect();
    cut.push(truncate_display(rest, room, ellipsis));
    cut
}

/// Breaks `text` into lines of at most `room` cells by the shared prose rule. Each line keeps the
/// byte offset where it starts in `text`.
fn wrap(text: &str, room: usize) -> Vec<(usize, String)> {
    crate::terminal_text::wrap_str(text, room)
        .into_iter()
        .filter(|range| !range.is_empty())
        .map(|range| (range.start, text[range].to_owned()))
        .collect()
}

#[cfg(test)]
mod tests;
