//! What every card a Panel shows in place of a content ends with below its own lines: one blank
//! row, then its buttons in a line, each dropped once the line has no room, then why its Desktop
//! button is disabled while that reason is known. A press anywhere else on the card focuses its
//! Panel, as a press on a terminal does.
use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, NavigationState, OperationState, PointerPresentation, action_rect,
    render_action,
};
use super::{HitLayer, HitMapBuilder, Locale, Role, Theme};
use crate::localization::{ContentCardLabel, DesktopButton};
use crate::terminal_text::wrap_text;
use crate::tui_hit_map::{
    ContentCardAction, DrawnContentTarget, HitTarget, InteractionSpec, InteractionTarget,
    PrimaryContract, ProjectedPointer,
};
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Text},
    widgets::Paragraph,
};

/// One of a card's buttons: what it does, what it says, and whether it is enabled.
pub(super) type Button = (ContentCardAction, ContentCardLabel, bool);

/// What a card paints: its lines of text, its buttons in reading order, its Desktop button's
/// state, and the content its buttons act on.
pub(super) struct Card {
    pub(super) lines: Vec<Line<'static>>,
    pub(super) buttons: Vec<Button>,
    pub(super) desktop: DesktopButton,
    pub(super) target: DrawnContentTarget,
    pub(super) locale: Locale,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    card: Card,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let text = wrap_text(&Text::from(card.lines), area.width);
    let rows = u16::try_from(text.lines.len()).unwrap_or(u16::MAX);
    frame.render_widget(Paragraph::new(text), area);
    paint_controls(
        frame,
        area,
        rows,
        (&card.buttons, card.desktop, &card.target),
        card.locale,
        theme,
        hits,
    );
    // Recorded after the buttons, which keep their cells.
    hits.record(
        HitLayer::Foreground,
        area,
        HitTarget::ContentCardBody(card.target),
    );
}

/// The card's buttons below its `rows` of text, then why its Desktop button is disabled.
fn paint_controls(
    frame: &mut Frame<'_>,
    area: Rect,
    rows: u16,
    (buttons, desktop, target): (&[Button], DesktopButton, &DrawnContentTarget),
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    // One blank row parts the buttons from the text; a card too short for them keeps the text.
    let y = area.y.saturating_add(rows).saturating_add(1);
    if y >= area.bottom() {
        return;
    }
    let mut x = area.x;
    for &(action, label, enabled) in buttons {
        let row = Rect::new(x, y, area.right().saturating_sub(x), 1);
        let target = InteractionTarget::ContentCard(action, target.clone());
        let label = locale.content_card_label(label);
        let Some(painted) = paint_button(frame, row, (label, enabled), target, theme, hits) else {
            break;
        };
        x = painted.right().saturating_add(2);
    }
    let reason_y = y.saturating_add(1);
    if let DesktopButton::Disabled(reason) = desktop
        && reason_y < area.bottom()
    {
        let reason = Line::styled(
            locale.desktop_unavailable(reason),
            theme.style(Role::TextSecondary),
        );
        let text = wrap_text(&Text::from(reason), area.width);
        let rows = area.bottom().saturating_sub(reason_y);
        frame.render_widget(
            Paragraph::new(text),
            Rect::new(area.x, reason_y, area.width, rows),
        );
    }
}

fn paint_button(
    frame: &mut Frame<'_>,
    area: Rect,
    (label, enabled): (&str, bool),
    target: InteractionTarget,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let spec = |pointer| {
        ActionSpec::new(
            label,
            ActionKind::Secondary,
            ControlSurface::Chrome,
            InteractionState::new(
                FocusState::Unfocused,
                pointer,
                NavigationState::None,
                CurrentState::NotCurrent,
                CheckedState::Unchecked,
                if enabled {
                    Availability::Enabled
                } else {
                    Availability::Disabled
                },
                OperationState::Idle,
            ),
        )
    };
    let rect = action_rect(frame.area(), area, spec(PointerPresentation::Rest), theme)?;
    let interaction = if enabled {
        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
    } else {
        InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
    };
    let pointer =
        match hits.projected_pointer(HitLayer::Foreground, rect, rect, &target, interaction) {
            ProjectedPointer::Rest => PointerPresentation::Rest,
            ProjectedPointer::Hovered => PointerPresentation::Hovered,
            ProjectedPointer::Pressed => PointerPresentation::Pressed,
        };
    let painted = render_action(frame, area, spec(pointer), theme)?;
    if painted != rect {
        return None;
    }
    hits.record_interaction(HitLayer::Foreground, rect, rect, target, interaction);
    Some(rect)
}
