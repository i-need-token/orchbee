//! The card a Panel shows in place of a file, which only the GUI's editors open: the file's path,
//! after its title where that says more than the file's name, as a change's does, or its title
//! alone when it names no single file, and the machine it reads from where that differs
//! from its Tab's, marked as every level marks its machine, then a line while another window holds
//! unsaved changes to it. Below them sit its buttons: Open in Desktop, and Copy path while the file
//! names one. While Open in Desktop is disabled for a known reason, the row below the buttons says
//! it. A press anywhere else on the card focuses its Panel, as a press on a terminal does.
use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, NavigationState, OperationState, PointerPresentation, action_rect,
    render_action,
};
use super::machine_marks::Mark;
use super::{HitLayer, HitMapBuilder, Locale, Role, Theme};
use crate::localization::ContentCardLabel;
use crate::localization::DesktopButton;
use crate::terminal_text::wrap_text;
use crate::tui_hit_map::{
    ContentCardAction, DrawnContentTarget, HitTarget, InteractionSpec, InteractionTarget,
    PrimaryContract, ProjectedPointer,
};
use crate::workbench_projection::ClientFile;
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Span, Text},
    widgets::Paragraph,
};

/// What the card paints: the shown file, its machine mark, its Open in Desktop button, whether
/// another window holds unsaved changes to it, and the content its buttons act on.
pub(super) struct Card<'a> {
    pub(super) file: &'a ClientFile,
    pub(super) mark: Option<&'a Mark>,
    pub(super) desktop: DesktopButton,
    pub(super) unsaved: bool,
    pub(super) target: DrawnContentTarget,
    pub(super) locale: Locale,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    card: Card<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let base = theme.style(Role::TextPrimary);
    let file = card.file;
    // A title that says more than the file's name, as a change's or a preview's does, leads its
    // path.
    let title = match file.path() {
        Some(path) if file.label() == file_name(path.as_str()) => path.as_str(),
        Some(_) | None => file.label(),
    };
    let mut spans = vec![Span::styled(title.to_owned(), base)];
    if let Some(mark) = card.mark {
        spans.extend(mark.spans(mark.width(), base, None, theme));
    }
    let mut lines = vec![Line::from(spans)];
    if let Some(path) = file.path().filter(|path| path.as_str() != title) {
        lines.push(Line::styled(
            path.as_str().to_owned(),
            theme.style(Role::TextSecondary),
        ));
    }
    if card.unsaved {
        lines.push(Line::styled(
            card.locale.content_card_unsaved(),
            theme.style(Role::StatusWarning),
        ));
    }
    let text = wrap_text(&Text::from(lines), area.width);
    let rows = u16::try_from(text.lines.len()).unwrap_or(u16::MAX);
    frame.render_widget(Paragraph::new(text), area);
    paint_controls(frame, area, rows, &card, theme, hits);
    // Recorded after the buttons, which keep their cells.
    hits.record(
        HitLayer::Foreground,
        area,
        HitTarget::ContentCardBody(card.target),
    );
}

/// The card's buttons below its `rows` of text, then why Open in Desktop is disabled.
fn paint_controls(
    frame: &mut Frame<'_>,
    area: Rect,
    rows: u16,
    card: &Card<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let file = card.file;
    // One blank row parts the buttons from the text; a card too short for them keeps the text.
    let y = area.y.saturating_add(rows).saturating_add(1);
    if y >= area.bottom() {
        return;
    }
    let open = (
        ContentCardAction::ShowInDesktop,
        ContentCardLabel::OpenInDesktop,
        card.desktop == DesktopButton::Enabled,
    );
    // A file that names no single path has none to copy.
    let copy = file.path().map(|_| {
        (
            ContentCardAction::CopyPath,
            ContentCardLabel::CopyPath,
            true,
        )
    });
    let mut x = area.x;
    for (action, label, enabled) in std::iter::once(open).chain(copy) {
        let row = Rect::new(x, y, area.right().saturating_sub(x), 1);
        let target = InteractionTarget::ContentCard(action, card.target.clone());
        let label = card.locale.content_card_label(label);
        let Some(painted) = paint_button(frame, row, (label, enabled), target, theme, hits) else {
            break;
        };
        x = painted.right().saturating_add(2);
    }
    let reason_y = y.saturating_add(1);
    if let DesktopButton::Disabled(reason) = card.desktop
        && reason_y < area.bottom()
    {
        let reason = Line::styled(
            card.locale.desktop_unavailable(reason),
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

/// The last component of `path`, under either separator.
fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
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
