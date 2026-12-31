//! Paints a line on the status row that a person can act on and close: what it says, its action
//! and the control that closes it, in the longest form that fits whole. The line keeps clear of the
//! caret, so nothing the person types runs beneath it, and steps aside where no form fits.

use super::{
    Frame, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget, PrimaryContract, Rect,
    Role, Theme,
    controls::{
        ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState,
        FocusState, IconActionGlyph, IconActionSpec, InteractionState, NavigationState,
        OperationState, PointerPresentation, action_rect, icon_action_rect, render_action,
        render_icon_action,
    },
    status_line::notice_marker_width,
    tabs::pointer_presentation,
};
use crate::terminal_text::display_width;
use crate::tui_hit_map::GlobalChromeAction;
use ratatui::{
    layout::Position,
    text::{Line, Span},
    widgets::{Clear, Paragraph},
};

/// The blank cell inside each end of the line's surface.
const EDGE: u16 = 1;
/// Blank cells between what the line says and its action.
const ACTION_GAP: u16 = 2;
/// Blank cells between the action and the close control.
const CLOSE_GAP: u16 = 1;
/// Cells from the caret to the line: the caret's own and one that stays blank.
const CARET_GAP: u16 = 2;

pub(super) struct ClosableLine<'a> {
    /// What it says, longest first.
    pub(super) words: &'a [&'a str],
    /// The action's label and what it does; none for a line that only tells.
    pub(super) action: Option<(&'a str, GlobalChromeAction)>,
    pub(super) close: GlobalChromeAction,
}

/// Where each part of one line goes on the status row.
struct Place<'a> {
    surface: Rect,
    words: &'a str,
    action: Option<Rect>,
    close: Rect,
}

const fn action_spec(label: &str, pointer: PointerPresentation) -> ActionSpec<'_> {
    ActionSpec::new(
        label,
        ActionKind::Secondary,
        ControlSurface::Overlay,
        InteractionState::new(
            FocusState::Unfocused,
            pointer,
            NavigationState::None,
            CurrentState::NotCurrent,
            CheckedState::Unchecked,
            Availability::Enabled,
            OperationState::Idle,
        ),
    )
}

/// The longest form of `line` that fits whole on `row` beside a caret on it.
fn place<'a>(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    line: &ClosableLine<'a>,
    theme: &Theme,
) -> Option<Place<'a>> {
    let action = match &line.action {
        Some((label, _)) => {
            let rest = action_spec(label, PointerPresentation::Rest);
            Some(action_rect(bounds, row, rest, theme)?.width)
        }
        None => None,
    };
    let close = icon_action_rect(bounds, row)?.width;
    let marker = u16::try_from(notice_marker_width(theme)).ok()?;
    let left = caret
        .filter(|caret| caret.y == row.y)
        .map_or(row.x, |caret| row.x.max(caret.x.saturating_add(CARET_GAP)));
    let room = row.right().checked_sub(left)?;
    line.words.iter().find_map(|words| {
        let said = u16::try_from(display_width(words)).ok()?;
        let acts = action.map_or(0, |width| width + CLOSE_GAP);
        let width = EDGE + marker + said + ACTION_GAP + acts + close + EDGE;
        if width > room {
            return None;
        }
        let close = Rect::new(row.right() - EDGE - close, row.y, close, 1);
        Some(Place {
            surface: Rect::new(row.right() - width, row.y, width, 1),
            words,
            action: action.map(|width| Rect::new(close.x - CLOSE_GAP - width, row.y, width, 1)),
            close,
        })
    })
}

/// Whether `line` would fit on `row` now.
pub(super) fn fits(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    line: &ClosableLine<'_>,
    theme: &Theme,
) -> bool {
    place(bounds, row, caret, line, theme).is_some()
}

/// Paints `line` at the end of `row` and returns the cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    line: &ClosableLine<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let place = place(frame.area(), row, caret, line, theme)?;
    frame.render_widget(Clear, place.surface);
    frame
        .buffer_mut()
        .set_style(place.surface, theme.style(Role::SurfaceOverlay));
    let after = place.action.unwrap_or(place.close);
    let said = Rect::new(
        place.surface.x + EDGE,
        row.y,
        after.x - ACTION_GAP - place.surface.x - EDGE,
        1,
    );
    frame.render_widget(
        Paragraph::new(Line::from(vec![
            Span::styled(
                format!("{} ", theme.glyphs.status_bullet),
                theme.style(Role::StatusInfo),
            ),
            Span::styled(place.words, theme.style(Role::TextPrimary)),
        ])),
        said,
    );
    let interaction = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
    let pointer = |hits: &HitMapBuilder, rect: Rect, target: &InteractionTarget| {
        pointer_presentation(hits.projected_pointer(
            HitLayer::Status,
            rect,
            rect,
            target,
            interaction,
        ))
    };
    if let (Some(rect), Some((label, action))) = (place.action, &line.action) {
        let target = InteractionTarget::GlobalChrome(action.clone());
        let spec = action_spec(label, pointer(hits, rect, &target));
        if render_action(frame, rect, spec, theme) == Some(rect) {
            hits.record_interaction(HitLayer::Status, rect, rect, target, interaction);
        }
    }
    let close = InteractionTarget::GlobalChrome(line.close.clone());
    let spec = IconActionSpec::new(
        IconActionGlyph::Close,
        ControlSurface::Overlay,
        Availability::Enabled,
        pointer(hits, place.close, &close),
    );
    if render_icon_action(frame, place.close, spec, theme) == Some(place.close) {
        hits.record_interaction(
            HitLayer::Status,
            place.close,
            place.close,
            close,
            interaction,
        );
    }
    Some(place.surface)
}
