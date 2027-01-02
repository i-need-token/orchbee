//! Paints one line on the status row that a person can act on: what it says, its actions and the
//! control that closes it, in the longest form that fits whole. The line keeps clear of the caret,
//! so nothing the person types runs beneath it, and steps aside where no form fits.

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
/// Blank cells between what the line says and its first control.
const ACTION_GAP: u16 = 2;
/// Blank cells between two controls.
const CONTROL_GAP: u16 = 1;
/// Cells from the caret to the line: the caret's own and one that stays blank.
const CARET_GAP: u16 = 2;

pub(super) struct ActionLine<'a> {
    /// What it says, longest first.
    pub(super) words: &'a [&'a str],
    /// Each action's label and what it does, from start to end.
    pub(super) actions: [Option<(&'a str, GlobalChromeAction)>; 2],
    /// What the control that closes it does.
    pub(super) close: Option<GlobalChromeAction>,
}

/// Where each part of one line goes on the status row.
struct Place<'a> {
    surface: Rect,
    words: &'a str,
    said: Rect,
    actions: [Option<Rect>; 2],
    close: Option<Rect>,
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
    line: &ActionLine<'a>,
    theme: &Theme,
) -> Option<Place<'a>> {
    let mut actions = [None; 2];
    for (width, action) in actions.iter_mut().zip(line.actions) {
        if let Some((label, _)) = action {
            let rest = action_spec(label, PointerPresentation::Rest);
            *width = Some(action_rect(bounds, row, rest, theme)?.width);
        }
    }
    let close = match line.close {
        Some(_) => Some(icon_action_rect(bounds, row)?.width),
        None => None,
    };
    let controls = actions
        .iter()
        .chain([&close])
        .flatten()
        .map(|width| width + CONTROL_GAP)
        .reduce(|all, next| all + next)
        .map_or(0, |all| ACTION_GAP + all - CONTROL_GAP);
    let marker = u16::try_from(notice_marker_width(theme)).ok()?;
    let left = caret
        .filter(|caret| caret.y == row.y)
        .map_or(row.x, |caret| row.x.max(caret.x.saturating_add(CARET_GAP)));
    let room = row.right().checked_sub(left)?;
    line.words.iter().find_map(|words| {
        let said = marker + u16::try_from(display_width(words)).ok()?;
        let width = EDGE + said + controls + EDGE;
        if width > room {
            return None;
        }
        let surface = Rect::new(row.right() - width, row.y, width, 1);
        // The controls stand at the line's end, so the last of them is placed first.
        let mut end = surface.right() - EDGE;
        let mut before = |width: u16| {
            let control = Rect::new(end - width, row.y, width, 1);
            end = control.x - CONTROL_GAP;
            control
        };
        let close = close.map(&mut before);
        let [first, second] = actions;
        let second = second.map(&mut before);
        Some(Place {
            surface,
            words,
            said: Rect::new(surface.x + EDGE, row.y, said, 1),
            actions: [first.map(before), second],
            close,
        })
    })
}

/// Whether `line` would fit on `row` now.
pub(super) fn fits(
    bounds: Rect,
    row: Rect,
    caret: Option<Position>,
    line: &ActionLine<'_>,
    theme: &Theme,
) -> bool {
    place(bounds, row, caret, line, theme).is_some()
}

/// Paints `line` at the end of `row` and returns the cells it covers.
pub(super) fn render(
    frame: &mut Frame<'_>,
    row: Rect,
    caret: Option<Position>,
    line: &ActionLine<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let place = place(frame.area(), row, caret, line, theme)?;
    frame.render_widget(Clear, place.surface);
    frame
        .buffer_mut()
        .set_style(place.surface, theme.style(Role::SurfaceOverlay));
    frame.render_widget(
        Paragraph::new(Line::from(vec![
            Span::styled(
                format!("{} ", theme.glyphs.status_bullet),
                theme.style(Role::StatusInfo),
            ),
            Span::styled(place.words, theme.style(Role::TextPrimary)),
        ])),
        place.said,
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
    for ((label, action), rect) in line
        .actions
        .into_iter()
        .zip(place.actions)
        .filter_map(|(action, rect)| action.zip(rect))
    {
        let target = InteractionTarget::GlobalChrome(action);
        let spec = action_spec(label, pointer(hits, rect, &target));
        if render_action(frame, rect, spec, theme) == Some(rect) {
            hits.record_interaction(HitLayer::Status, rect, rect, target, interaction);
        }
    }
    if let Some((action, rect)) = line.close.zip(place.close) {
        let target = InteractionTarget::GlobalChrome(action);
        let spec = IconActionSpec::new(
            IconActionGlyph::Close,
            ControlSurface::Overlay,
            Availability::Enabled,
            pointer(hits, rect, &target),
        );
        if render_icon_action(frame, rect, spec, theme) == Some(rect) {
            hits.record_interaction(HitLayer::Status, rect, rect, target, interaction);
        }
    }
    Some(place.surface)
}
