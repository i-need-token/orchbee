//! Paints the one-time hint on the status line: what it says, its action and the control that closes
//! it, in the longest form that fits whole. The hint keeps clear of the caret, so nothing the person
//! types runs beneath it, and steps aside where no form fits.

use super::{
    Frame, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget, Locale, PrimaryContract,
    Rect, Role, Theme,
    controls::{
        ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState,
        FocusState, IconActionGlyph, IconActionSpec, InteractionState, NavigationState,
        OperationState, PointerPresentation, action_rect, icon_action_rect, render_action,
        render_icon_action,
    },
    status_line::notice_marker_width,
    tabs::pointer_presentation,
};
use crate::one_time_hint::OneTimeHint;
use crate::terminal_text::display_width;
use crate::tui_hit_map::GlobalChromeAction;
use ratatui::{
    layout::Position,
    text::{Line, Span},
    widgets::{Clear, Paragraph},
};

/// The blank cell inside each end of the hint's surface.
const EDGE: u16 = 1;
/// Blank cells between what the hint says and its action.
const ACTION_GAP: u16 = 2;
/// Blank cells between the action and the close control.
const CLOSE_GAP: u16 = 1;
/// Cells from the caret to the hint: the caret's own and one that stays blank.
const CARET_GAP: u16 = 2;

/// Where each part of one hint goes on the status row.
struct Place {
    surface: Rect,
    words: &'static str,
    action: Rect,
    close: Rect,
}

fn action_spec(
    locale: Locale,
    hint: OneTimeHint,
    pointer: PointerPresentation,
) -> ActionSpec<'static> {
    ActionSpec::new(
        locale.one_time_hint_action(hint),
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

/// The longest form of `hint` that fits whole on `row` beside a caret on it.
fn place(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    hint: OneTimeHint,
    locale: Locale,
    theme: &Theme,
) -> Option<Place> {
    let rest = action_spec(locale, hint, PointerPresentation::Rest);
    let action = action_rect(bounds, row, rest, theme)?.width;
    let close = icon_action_rect(bounds, row)?.width;
    let marker = u16::try_from(notice_marker_width(theme)).ok()?;
    let left = caret
        .filter(|caret| caret.y == row.y)
        .map_or(row.x, |caret| row.x.max(caret.x.saturating_add(CARET_GAP)));
    let room = row.right().checked_sub(left)?;
    locale.one_time_hint(hint).iter().find_map(|words| {
        let said = u16::try_from(display_width(words)).ok()?;
        let width = EDGE + marker + said + ACTION_GAP + action + CLOSE_GAP + close + EDGE;
        if width > room {
            return None;
        }
        let close = Rect::new(row.right() - EDGE - close, row.y, close, 1);
        Some(Place {
            surface: Rect::new(row.right() - width, row.y, width, 1),
            words,
            action: Rect::new(close.x - CLOSE_GAP - action, row.y, action, 1),
            close,
        })
    })
}

/// Whether either hint would fit on `row` now, so that one can show at once.
pub(super) fn fits(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    locale: Locale,
    theme: &Theme,
) -> bool {
    [OneTimeHint::DesktopApp, OneTimeHint::Star]
        .into_iter()
        .all(|hint| place(bounds, row, caret, hint, locale, theme).is_some())
}

/// Paints `hint` at the end of `row` and returns the cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    hint: OneTimeHint,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let place = place(frame.area(), row, caret, hint, locale, theme)?;
    frame.render_widget(Clear, place.surface);
    frame
        .buffer_mut()
        .set_style(place.surface, theme.style(Role::SurfaceOverlay));
    let said = Rect::new(
        place.surface.x + EDGE,
        row.y,
        place.action.x - ACTION_GAP - place.surface.x - EDGE,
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
    let open = InteractionTarget::GlobalChrome(GlobalChromeAction::OpenHintPage(hint));
    let spec = action_spec(locale, hint, pointer(hits, place.action, &open));
    if render_action(frame, place.action, spec, theme) == Some(place.action) {
        hits.record_interaction(
            HitLayer::Status,
            place.action,
            place.action,
            open,
            interaction,
        );
    }
    let close = InteractionTarget::GlobalChrome(GlobalChromeAction::CloseHint);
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
