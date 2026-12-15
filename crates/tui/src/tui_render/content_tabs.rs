//! A Panel holding several contents names each on one row of tabs: on its frame line where its Tab
//! frames several panes, or on a row of its own above a bare pane. The shown content's tab takes
//! the current fill, in the focus color in the focused Panel, and the others read secondary; a
//! click on one shows it, and a drag of one moves that content. Tabs that no longer fit give way to
//! an ellipsis after the last that does, and the shown tab always stays.

use ratatui::{
    style::{Modifier, Style},
    text::{Line, Span},
};

use super::{Frame, HitMapBuilder, Rect, Role, Theme, machine_marks::Mark};
use crate::{
    terminal_text::{display_width, line_display_width, sanitize_terminal_text, truncate_display},
    tui_hit_map::{DrawnContentTarget, HitLayer, HitTarget},
};
use orchbee_workbench_protocol::{MetadataState, WorkbenchPanelId, WorkbenchTabId};

/// The most cells one tab's name takes before it is cut.
const NAME_CELLS: usize = 24;

/// One content's tab: its name, its Agent's state where its terminal runs one, and its machine
/// where that differs from its Tab's.
pub(super) struct ContentTab {
    pub(super) identity: String,
    pub(super) name: String,
    pub(super) state: Option<MetadataState>,
    pub(super) mark: Option<Mark>,
}

/// A Panel's content tabs as one Client shows them.
pub(super) struct ContentTabs {
    pub(super) tab: WorkbenchTabId,
    pub(super) panel: WorkbenchPanelId,
    pub(super) contents: Vec<ContentTab>,
    /// The identity of the content the Panel shows.
    pub(super) shown: String,
    /// The Panel owns input, so its shown tab takes the focus color.
    pub(super) focused: bool,
    /// On a frame line the tabs part with the frame's rule over the canvas; on a row of their own
    /// they part with a blank cell over the strip.
    pub(super) embedded: bool,
    pub(super) working_frame: usize,
}

/// What [`paint`] painted: the cells its tabs and ellipsis take from the line's start, and each
/// painted tab's content position and cells, in order.
pub(super) struct PaintedTabs {
    pub(super) width: u16,
    pub(super) tabs: Vec<(usize, Rect)>,
}

struct Item {
    spans: Vec<Span<'static>>,
    width: usize,
    identity: String,
    current: bool,
}

/// Paints the tabs from the start of `line`.
pub(super) fn paint(
    frame: &mut Frame<'_>,
    line: Rect,
    tabs: &ContentTabs,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> PaintedTabs {
    let surface = if tabs.embedded {
        Role::SurfaceCanvas
    } else {
        Role::SurfaceStrip
    };
    let items: Vec<Item> = tabs
        .contents
        .iter()
        .map(|content| item(content, tabs, surface, theme))
        .collect();
    let width = usize::from(line.width);
    let ellipsis = theme.glyphs.ellipsis;
    let ellipsis_width = display_width(ellipsis);
    // Each tab after the first takes one parting cell before it.
    let span = |range: &[Item]| -> usize {
        range.iter().map(|item| item.width).sum::<usize>() + range.len().saturating_sub(1)
    };
    let current = items.iter().position(|item| item.current).unwrap_or(0);
    // The first tabs that fit, keeping room for the ellipsis after them, then the shown one alone
    // where it would not be among them.
    let mut end = items.len();
    while end > 0
        && span(&items[..end]) + usize::from(end < items.len()) * (1 + ellipsis_width) > width
    {
        end -= 1;
    }
    let mut start = 0;
    if current >= end {
        start = current;
        end = current + 1;
    }
    let mut x = line.x;
    let right = line.right();
    let mut painted = Vec::new();
    for (index, item) in items[start..end].iter().enumerate() {
        if index > 0 {
            x = x.saturating_add(1);
        }
        let room = right.saturating_sub(x);
        if room == 0 {
            break;
        }
        let spans = Line::from(item.spans.clone());
        frame.buffer_mut().set_line(x, line.y, &spans, room);
        let cells = u16::try_from(item.width).unwrap_or(u16::MAX).min(room);
        let rect = Rect::new(x, line.y, cells, 1);
        hits.record(
            HitLayer::Foreground,
            rect,
            HitTarget::PanelContent(DrawnContentTarget {
                tab: tabs.tab.clone(),
                panel: tabs.panel.clone(),
                content: item.identity.clone(),
                shown: tabs.shown.clone(),
            }),
        );
        painted.push((start + index, rect));
        x = x.saturating_add(cells);
    }
    if end < items.len() || start > 0 {
        let room = right.saturating_sub(x.saturating_add(1));
        if room > 0 {
            x = x.saturating_add(1);
            let style = theme.content_on_surface(
                surface,
                None,
                Some(Role::TextSecondary),
                theme.style(Role::TextSecondary),
            );
            frame
                .buffer_mut()
                .set_stringn(x, line.y, ellipsis, usize::from(room), style);
            x = x.saturating_add(u16::try_from(ellipsis_width).unwrap_or(u16::MAX).min(room));
        }
    }
    PaintedTabs {
        width: x.saturating_sub(line.x),
        tabs: painted,
    }
}

/// One tab's cells: its Agent's state glyph, its name and its machine mark, padded by a cell on
/// each side.
fn item(content: &ContentTab, tabs: &ContentTabs, surface: Role, theme: &Theme) -> Item {
    let current = content.identity == tabs.shown;
    let text = if current {
        let role = if tabs.focused {
            Role::AccentFocus
        } else {
            Role::TextPrimary
        };
        theme
            .content_on_surface(
                surface,
                Some(Role::SurfaceCurrent),
                Some(role),
                theme.style(role),
            )
            .add_modifier(Modifier::BOLD)
    } else {
        theme
            .content_on_surface(
                surface,
                None,
                Some(Role::TextSecondary),
                theme.style(Role::TextSecondary),
            )
            .remove_modifier(Modifier::BOLD)
    };
    let mut spans = vec![Span::styled(" ", text)];
    if let Some(state) = content.state {
        let glyph = theme
            .agent_style(state, tabs.working_frame)
            .remove_modifier(Modifier::BOLD);
        spans.push(Span::styled(
            super::sidebar_text::state_glyph(state, theme, tabs.working_frame),
            Style {
                bg: text.bg,
                ..glyph
            },
        ));
        spans.push(Span::styled(" ", text));
    }
    spans.push(Span::styled(
        truncate_display(
            &sanitize_terminal_text(&content.name),
            NAME_CELLS,
            theme.glyphs.ellipsis,
        ),
        text,
    ));
    if let Some(mark) = &content.mark {
        spans.extend(mark.spans(mark.width(), text, None, theme));
    }
    spans.push(Span::styled(" ", text));
    let width = line_display_width(&Line::from(spans.clone()));
    Item {
        spans,
        width,
        identity: content.identity.clone(),
        current,
    }
}
