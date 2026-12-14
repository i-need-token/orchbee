//! Paints the question a terminal's restart on another machine asks before it stops a program. It
//! records only the controls tied to its token, and neither reads what runs nor moves anything.

use super::controls::ActionKind;
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog,
};
use crate::action_projection::ActionTone;
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::localization::{Locale, display_name};
use crate::machine_change::{Name, Stops};
use crate::machine_picker::MoveConfirmation;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, widgets::Clear};

/// Paints `confirmation` over the whole viewport, and says whether the whole question was shown.
/// It looks and answers as the close-Workspace confirmation does; a window that cannot hold it
/// shows the TUI's size notice instead.
pub(super) fn render(
    frame: &mut Frame<'_>,
    confirmation: &MoveConfirmation,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> bool {
    let question = &confirmation.question;
    // An Agent by its name, else a title that names a program Orchbee knows; the rest are counted.
    let names: Vec<String> = match &question.stops {
        Stops::Busy { names, .. } => names
            .iter()
            .filter_map(|name| match name {
                Name::Agent(name) | Name::Shown(name) => {
                    Some(sanitize_terminal_text(name).into_owned())
                }
                Name::Title(title) => display_name(&sanitize_terminal_text(title), locale),
            })
            .collect(),
        Stops::Unread => Vec::new(),
    };
    let to = sanitize_terminal_text(&question.to);
    // What stops is read whole before the primary button acts: the one program the terminal
    // stops, by name where it is known.
    let title = locale.machine_restart_title(&to);
    let rows = vec![
        DialogRow::Whole {
            text: locale
                .machine_restart_sentence(names.first().map(String::as_str))
                .into(),
            role: Role::TextPrimary,
            widen: false,
        },
        DialogRow::Prose(locale.machine_move_files().into()),
    ];
    paint(
        frame,
        confirmation,
        &title,
        rows,
        locale.machine_restart_confirm(),
        locale,
        theme,
        hits,
    )
}

/// Paints the question titled `title` with `rows` and the destructive `confirm` button, as the
/// close-Workspace confirmation looks and answers.
#[expect(
    clippy::too_many_arguments,
    reason = "the question's own text beside the frame, theme and hit map every dialog paints with"
)]
fn paint(
    frame: &mut Frame<'_>,
    confirmation: &MoveConfirmation,
    title: &str,
    rows: Vec<DialogRow<'_>>,
    confirm: &str,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> bool {
    let escape = modal_key_label(theme, &Binding::new(KeyCode::Esc, Modifiers::NONE));
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let actions = [
        ModalAction::new(
            locale.workspace_close_cancel_label(),
            ActionKind::Secondary,
            true,
        )
        .with_shortcut(&escape),
        ModalAction::new(confirm, ActionKind::Primary, true)
            .with_shortcut(&enter)
            .with_tone(ActionTone::Destructive)
            .focused(true),
    ];
    let dialog = Dialog {
        title,
        class: DialogClass::Narrow,
        rows,
        footer: DialogFooter::Actions(&actions),
    };
    let target = |confirm| HitTarget::MachineMove {
        token: confirmation.token,
        confirm,
    };
    let targets = DialogTargets {
        close: target(false),
        actions: &[target(false), target(true)],
        dismiss_outside: false,
        scroll: None,
    };
    let viewport = frame.area();
    let Some(layout) = dialog_layout(viewport, &dialog, theme) else {
        // The question still owns every key and press; enlarging the window shows it again.
        hits.start_modal();
        frame.render_widget(Clear, viewport);
        super::render_too_small_notice(frame, viewport, locale.shell(), theme);
        return false;
    };
    paint_dialog(frame, &dialog, &layout, &targets, theme, hits);
    true
}
