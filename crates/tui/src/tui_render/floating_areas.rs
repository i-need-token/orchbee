//! Floating windows as this window shows them: the strip of the one shown in place of the layout,
//! led by its name and ended by `[_]` and `[x]`, and a picture-in-picture box for each other at the
//! layout's bottom right. A box names the content a restore shows, how many contents the window
//! holds when more than one, its Agent's state or its file's path, and the last line its terminal
//! shows; a press restores it. Where the window is too small for boxes, the status line counts them
//! instead.

use ratatui::{
    Frame,
    layout::Rect,
    style::Modifier,
    text::{Line, Span},
    widgets::{Clear, Paragraph},
};

use super::{controls, modal, sidebar_text, tabs};
use crate::client_view::ClientView;
use crate::localization::Locale;
use crate::read_only_view::{MAXIMUM_PICTURE_VIEWS, ReadOnlyTarget};
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{
    FloatingAreaControl, HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget,
    PrimaryContract, TooltipContent,
};
use crate::tui_theme::{Role, Theme};
use crate::workbench_state::AreaSummary;

/// A picture-in-picture box's width, as the GUI's card is about a third of a terminal row.
const PICTURE_WIDTH: u16 = 32;
/// The narrowest strip that still leads with the floating window's name.
const LABEL_MINIMUM_STRIP: u16 = 40;

/// A floating window as its strip ends: the window its controls act on, the contents its close
/// names, and whether its `[□]` expands it or returns it to its box.
pub(super) struct StripFloat<'a> {
    pub(super) terminal_context_id: &'a orchbee_workbench_protocol::WorkbenchTerminalContextId,
    pub(super) contents: usize,
    /// `Some(true)` while it shows in a box, `Some(false)` while it shows expanded, and `None`
    /// where it cannot show in a box.
    pub(super) expand: Option<bool>,
    /// Whether the strip leads with the floating window's name, as it does in place of the
    /// layout; a box needs none.
    pub(super) labelled: bool,
}

/// Paints the strip controls of the floating window `shown` at the end of `strip`, and its name at
/// the start while `shown` says so, and returns what remains for its Tabs. A strip too narrow for
/// the controls keeps them out; the global menu still reaches them.
pub(super) fn strip_controls(
    frame: &mut Frame<'_>,
    strip: Rect,
    shown: Option<StripFloat<'_>>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Rect {
    let Some(shown) = shown.filter(|_| strip.height > 0 && strip.width >= 16) else {
        return strip;
    };
    let window = shown.terminal_context_id;
    let mut controls = vec![(
        controls::IconActionGlyph::Minimize,
        FloatingAreaControl::Shrink(window.clone()),
        locale.floating_shrink().to_owned(),
    )];
    if let Some(expand) = shown.expand {
        controls.push((
            controls::IconActionGlyph::Resize,
            FloatingAreaControl::Resize(window.clone()),
            locale.floating_resize(expand).to_owned(),
        ));
    }
    controls.push((
        controls::IconActionGlyph::Close,
        FloatingAreaControl::Close(window.clone()),
        locale.floating_close(shown.contents),
    ));
    let width = 1 + 3 * u16::try_from(controls.len()).unwrap_or(0);
    let area = Rect::new(strip.right().saturating_sub(width), strip.y, width, 1);
    frame
        .buffer_mut()
        .set_style(area, theme.style(Role::SurfaceStrip));
    for (offset, (glyph, control, label)) in (1..).step_by(3).zip(controls) {
        icon_control(
            frame,
            hits,
            Rect::new(area.x + offset, area.y, 3, 1),
            InteractionTarget::FloatingArea(control),
            glyph,
            TooltipContent::Action { label, key: None },
            theme,
        );
    }
    let mut remaining = Rect::new(strip.x, strip.y, strip.width - area.width, 1);
    if shown.labelled && strip.width >= LABEL_MINIMUM_STRIP {
        let label = locale.floating_label();
        let width = u16::try_from(display_width(label) + 2).unwrap_or(u16::MAX);
        let area = Rect::new(remaining.x, remaining.y, width.min(remaining.width), 1);
        frame
            .buffer_mut()
            .set_style(area, theme.style(Role::SurfaceStrip));
        frame.buffer_mut().set_line(
            area.x + 1,
            area.y,
            &Line::styled(
                label,
                theme
                    .style(Role::TextSecondary)
                    .add_modifier(Modifier::BOLD),
            ),
            area.width.saturating_sub(1),
        );
        remaining = Rect::new(area.right(), remaining.y, remaining.width - area.width, 1);
    }
    remaining
}

/// One three-cell control of the shown floating window's strip, with its hover and tooltip.
fn icon_control(
    frame: &mut Frame<'_>,
    hits: &mut HitMapBuilder,
    offered: Rect,
    interaction: InteractionTarget,
    glyph: controls::IconActionGlyph,
    tooltip: TooltipContent,
    theme: &Theme,
) {
    let Some(rect) = controls::icon_action_rect(frame.area(), offered) else {
        return;
    };
    let spec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
    let pointer = tabs::pointer_presentation(hits.projected_pointer(
        HitLayer::Foreground,
        rect,
        rect,
        &interaction,
        spec,
    ));
    if let Some(painted) = controls::render_icon_action(
        frame,
        offered,
        controls::IconActionSpec::new(
            glyph,
            controls::ControlSurface::Strip,
            controls::Availability::Enabled,
            pointer,
        ),
        theme,
    ) {
        hits.record_interaction_tooltip(HitLayer::Foreground, rect, &interaction, tooltip);
        hits.record_interaction(HitLayer::Foreground, rect, painted, interaction, spec);
    }
}

/// One picture-in-picture box: where it stands, what it stands for, its second row, and the
/// terminal whose last line ends it.
pub(super) struct Picture<'a> {
    pub(super) area: Rect,
    summary: &'a AreaSummary,
    detail: Option<Line<'static>>,
    last_line: Option<&'a ReadOnlyTarget>,
}

/// Places a box for each picture-in-picture, stacked up from the bottom right of `layout` while
/// they leave the upper half of it free; the rest count on the status line. While `views` can run,
/// the first boxes whose Tab shows a terminal end with its last line, as many as may read one.
/// Panes learn from the result, before they draw, which of their cells a box covers.
pub(super) fn place_pictures<'a>(
    layout: Rect,
    pictures: &'a [AreaSummary],
    views: bool,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
) -> Vec<Picture<'a>> {
    let width = PICTURE_WIDTH.min(layout.width.saturating_sub(2));
    let mut placed = Vec::new();
    if width < 12 {
        return placed;
    }
    // The last row stays free for the status line, which floats over it.
    let mut bottom = layout.bottom().saturating_sub(1);
    let ceiling = layout.y + layout.height / 2;
    let mut held = 0;
    for summary in pictures {
        let detail = detail(summary, view, locale, theme);
        let last_line = summary
            .terminal
            .as_ref()
            .filter(|_| views && held < MAXIMUM_PICTURE_VIEWS);
        let height = 3 + u16::from(detail.is_some()) + u16::from(last_line.is_some());
        let Some(top) = bottom.checked_sub(height).filter(|top| *top >= ceiling) else {
            break;
        };
        held += usize::from(last_line.is_some());
        placed.push(Picture {
            area: Rect::new(layout.right() - width - 1, top, width, height),
            summary,
            detail,
            last_line,
        });
        bottom = top;
    }
    placed
}

/// Paints the boxes [`place_pictures`] placed and returns the terminals whose last lines they show,
/// which keep a read-only view while they do. A box covers what lies beneath it, so a press there
/// restores its window alone.
pub(super) fn render_pictures(
    frame: &mut Frame<'_>,
    pictures: Vec<Picture<'_>>,
    last_line: impl Fn(&ReadOnlyTarget) -> Option<String>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Vec<ReadOnlyTarget> {
    let mut views = Vec::new();
    for Picture {
        area,
        summary: picture,
        detail,
        last_line: shown,
    } in pictures
    {
        let surface = modal::overlay_surface(theme, ratatui::widgets::Padding::horizontal(1));
        let inner = surface.inner(area);
        super::clear_crossing_wide_cells(frame, area);
        frame.render_widget(Clear, area);
        frame.render_widget(surface, area);
        let inner_width = usize::from(inner.width);
        let count = (picture.contents > 1).then(|| locale.picture_count(picture.contents));
        let count_width = count.as_deref().map_or(0, display_width);
        // The count stays whole; the name gives way first.
        let name = truncate_display(
            &sanitize_terminal_text(&picture.shown),
            inner_width.saturating_sub(count_width),
            theme.glyphs.ellipsis,
        );
        let mut spans = vec![Span::styled(
            name,
            theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD),
        )];
        if let Some(count) = count.filter(|_| count_width < inner_width) {
            spans.push(Span::styled(count, theme.style(Role::TextSecondary)));
        }
        frame.render_widget(
            Paragraph::new(Line::from(spans)),
            Rect::new(inner.x, inner.y, inner.width, 1),
        );
        let mut row = inner.y + 1;
        if let Some(detail) = detail {
            frame.render_widget(
                Paragraph::new(sidebar_text::fit(
                    detail,
                    inner_width,
                    theme.glyphs.ellipsis,
                )),
                Rect::new(inner.x, row, inner.width, 1),
            );
            row += 1;
        }
        if let Some(target) = shown {
            // Blank until the view's first frame arrives.
            if let Some(line) = last_line(target) {
                frame.render_widget(
                    Paragraph::new(Line::styled(
                        truncate_display(
                            &sanitize_terminal_text(&line),
                            inner_width,
                            theme.glyphs.ellipsis,
                        ),
                        theme.style(Role::TextSecondary),
                    )),
                    Rect::new(inner.x, row, inner.width, 1),
                );
            }
            views.push(target.clone());
        }
        let target = InteractionTarget::FloatingArea(FloatingAreaControl::Restore(
            picture.terminal_context_id.clone(),
        ));
        hits.record_interaction_tooltip(
            HitLayer::Chrome,
            area,
            &target,
            TooltipContent::Action {
                label: locale.picture_restore(&picture.shown),
                key: None,
            },
        );
        hits.record_interaction(
            HitLayer::Chrome,
            area,
            area,
            target,
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
        hits.record(HitLayer::ChromeSurface, area, HitTarget::OverlaySurface);
    }
    views
}

/// A box's second row: the state of the Agent in the Tab a restore shows, else the path of the
/// file or the address of the page it shows.
fn detail(
    picture: &AreaSummary,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
) -> Option<Line<'static>> {
    if let Some(agent) = view.machines.tab_agent(&picture.tab_id) {
        let (key, role) = sidebar_text::state_role(agent.state);
        return Some(Line::from(vec![
            Span::styled(
                format!("{} ", theme.agent_glyph(agent.state)),
                theme.style(role),
            ),
            Span::styled(
                locale.machine_picker_text(key).to_owned(),
                theme.style(role),
            ),
        ]));
    }
    picture.address.as_deref().map(|path| {
        Line::styled(
            sanitize_terminal_text(path).into_owned(),
            theme.style(Role::TextSecondary),
        )
    })
}
