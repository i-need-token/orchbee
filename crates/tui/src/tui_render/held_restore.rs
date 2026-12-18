//! The placeholder of a Panel a restore held: its heading, which names the unavailable saved
//! directory or how the terminal had ended before the restart, the directory it starts in when it
//! names one, and the buttons of its actions, the first leading: Retry, Start in home folder and
//! Close, or Reopen, Start in home folder once a Reopen found the folder gone, and Close, Close
//! where the held terminal closes from here. A Panel that holds an Agent's start names the Agent,
//! the folder it starts in when it names one, and that Desktop starts it, above a Close that does
//! not lead. Buttons that no longer fit beside the previous one
//! move to the next row; a button that fits nowhere is not painted and so cannot be clicked. The
//! focused button shows its focus only while the Panel owns keyboard input, so a sidebar,
//! navigator or overlay that holds the keys is the only region showing focus.

use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, NavigationState, OperationState, PointerPresentation, action_rect,
    render_action,
};
use crate::{
    localization::Locale,
    terminal_text::{sanitize_terminal_text, wrap_text},
    tui_hit_map::{
        HeldRestoreTarget, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget,
        PrimaryContract, ProjectedPointer,
    },
    tui_theme::{Role, Theme},
    workbench_client::HeldRestoreView,
    workbench_projection::PanelHold,
};
use ratatui::{
    Frame,
    layout::Rect,
    style::Modifier,
    text::{Line, Text},
    widgets::Paragraph,
};

pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    held: &HeldRestoreView<'_>,
    keyboard_focus: bool,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let heading = theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD);
    let (title, directory, hint) = match &held.hold {
        PanelHold::Restore(hold) => (
            locale.held_restore_heading(*hold),
            hold.saved_directory(),
            None,
        ),
        PanelHold::Draft(draft) => (
            locale.agent_draft_heading(crate::agent_provider::product_name(
                draft.provider_id.agent().id(),
            )),
            draft.directory.as_ref(),
            Some(locale.agent_draft_hint()),
        ),
    };
    let mut lines: Vec<Line<'_>> = wrap_text(&Text::from(title), area.width)
        .lines
        .into_iter()
        .map(|line| line.style(heading))
        .collect();
    let secondary = directory
        .map(|directory| sanitize_terminal_text(directory.as_str()))
        .into_iter()
        .chain(hint.map(std::borrow::Cow::Borrowed));
    for text in secondary {
        lines.extend(
            wrap_text(&Text::from(text), area.width)
                .lines
                .into_iter()
                .map(|line| line.style(theme.style(Role::TextSecondary))),
        );
    }
    let text_rows = u16::try_from(lines.len()).unwrap_or(u16::MAX);
    frame.render_widget(Paragraph::new(lines), area);
    let mut row = area.y.saturating_add(text_rows).saturating_add(1);
    let mut column = area.x;
    for (position, &action) in held.actions.iter().enumerate() {
        let target = InteractionTarget::HeldRestore(HeldRestoreTarget {
            panel: held.panel.clone(),
            presentation: held.presentation.clone(),
            action,
        });
        let spec = |pointer| {
            ActionSpec::new(
                locale.held_restore_action(action),
                // A draft's lone Close is no call to action: Desktop starts the conversation.
                if position == 0 && !matches!(held.hold, PanelHold::Draft(_)) {
                    ActionKind::Primary
                } else {
                    ActionKind::Secondary
                },
                ControlSurface::Canvas,
                InteractionState::new(
                    if keyboard_focus && held.focused == Some(action) {
                        FocusState::Focused
                    } else {
                        FocusState::Unfocused
                    },
                    pointer,
                    NavigationState::None,
                    CurrentState::NotCurrent,
                    CheckedState::Unchecked,
                    if held.pending {
                        Availability::Disabled
                    } else {
                        Availability::Enabled
                    },
                    OperationState::Idle,
                ),
            )
        };
        let interaction = if held.pending {
            InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
        } else {
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
        };
        let slot = |column: u16, row: u16| {
            Rect::new(
                column,
                row,
                area.right().saturating_sub(column),
                u16::from(row < area.bottom()),
            )
        };
        let mut rect = action_rect(
            area,
            slot(column, row),
            spec(PointerPresentation::Rest),
            theme,
        );
        if rect.is_none() && column > area.x {
            // Wrap to the next row, one blank row below.
            row = row.saturating_add(2);
            column = area.x;
            rect = action_rect(
                area,
                slot(column, row),
                spec(PointerPresentation::Rest),
                theme,
            );
        }
        let Some(rect) = rect else {
            continue;
        };
        let pointer =
            match hits.projected_pointer(HitLayer::Foreground, rect, rect, &target, interaction) {
                ProjectedPointer::Rest => PointerPresentation::Rest,
                ProjectedPointer::Hovered => PointerPresentation::Hovered,
                ProjectedPointer::Pressed => PointerPresentation::Pressed,
            };
        let Some(painted) = render_action(frame, slot(column, row), spec(pointer), theme) else {
            continue;
        };
        hits.record_interaction(HitLayer::Foreground, painted, painted, target, interaction);
        column = painted.right().saturating_add(1);
    }
}
