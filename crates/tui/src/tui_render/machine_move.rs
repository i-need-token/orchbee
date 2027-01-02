//! Paints the question a change of machine asks before it goes on: whether a terminal's restart on
//! another machine may stop its program, or whether what is open in a Workspace goes along. It
//! records only the controls tied to its token, and neither reads what runs nor moves anything.

use super::controls::ActionKind;
use super::modal::{
    ChoiceBox, Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction,
    dialog_layout, modal_key_label, paint_dialog,
};
use crate::action_projection::ActionTone;
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::confirmation_control::ConfirmationControl;
use crate::localization::{Locale, MOVED_NAMES, display_name};
use crate::machine_change::{MovedTerminals, Name, Question, WorkspaceMove};
use crate::machine_picker::MoveConfirmation;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, widgets::Clear};

/// One question's own part of the dialog.
struct Asked<'a> {
    title: String,
    /// The whole question first, then shorter ones for a window that cannot hold it.
    forms: Vec<Vec<DialogRow<'a>>>,
    confirm: &'static str,
    tone: ActionTone,
}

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
    let asked = match &confirmation.question {
        Question::Restart { to, name } => restart(to, name.as_ref(), locale),
        Question::Workspace(change) => workspace(change, confirmation, locale),
    };
    let target = |control| HitTarget::MachineMove {
        token: confirmation.token,
        control,
    };
    let escape = modal_key_label(theme, &Binding::new(KeyCode::Esc, Modifiers::NONE));
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let confirms = confirmation.focus == ConfirmationControl::Confirm;
    let confirm = ModalAction::new(asked.confirm, ActionKind::Primary, true)
        .with_tone(asked.tone)
        .focused(confirms);
    let actions = [
        ModalAction::new(
            locale.workspace_close_cancel_label(),
            ActionKind::Secondary,
            true,
        )
        .with_shortcut(&escape)
        .focused(confirmation.focus == ConfirmationControl::Cancel),
        // It carries Enter only while it holds the keys.
        if confirms {
            confirm.with_shortcut(&enter)
        } else {
            confirm
        },
    ];
    let mut dialog = Dialog {
        title: &asked.title,
        class: DialogClass::Narrow,
        rows: Vec::new(),
        footer: DialogFooter::Actions(&actions),
    };
    let targets = DialogTargets {
        close: target(ConfirmationControl::Cancel),
        actions: &[
            target(ConfirmationControl::Cancel),
            target(ConfirmationControl::Confirm),
        ],
        dismiss_outside: false,
        scroll: None,
    };
    let viewport = frame.area();
    let layout = asked.forms.into_iter().find_map(|rows| {
        dialog.rows = rows;
        dialog_layout(viewport, &dialog, theme)
    });
    let Some(layout) = layout else {
        // The question still owns every key and press; enlarging the window shows it again.
        hits.start_modal();
        frame.render_widget(Clear, viewport);
        super::render_too_small_notice(frame, viewport, locale.shell(), theme);
        return false;
    };
    paint_dialog(frame, &dialog, &layout, &targets, theme, hits);
    true
}

/// What a terminal's restart stops is read whole before the primary button acts: the program, an
/// Agent by its name, else a title that names a program Orchbee knows.
fn restart<'a>(to: &str, name: Option<&Name>, locale: Locale) -> Asked<'a> {
    let name = name.and_then(|name| match name {
        Name::Agent(name) | Name::Shown(name) => Some(sanitize_terminal_text(name).into_owned()),
        Name::Title(title) => display_name(&sanitize_terminal_text(title), locale),
    });
    Asked {
        title: locale.machine_restart_title(&sanitize_terminal_text(to)),
        forms: vec![vec![
            DialogRow::Whole {
                text: locale.machine_restart_sentence(name.as_deref()).into(),
                role: Role::TextPrimary,
                widen: false,
            },
            DialogRow::Prose(locale.machine_move_files().into()),
        ]],
        confirm: locale.machine_restart_confirm(),
        tone: ActionTone::Destructive,
    }
}

/// A window that cannot hold every name shows the first of each sentence alone, and one that cannot
/// hold that either leaves out what stays, which the change does not touch.
fn workspace<'a>(
    change: &'a WorkspaceMove,
    confirmation: &MoveConfirmation,
    locale: Locale,
) -> Asked<'a> {
    Asked {
        title: locale.workspace_move_title(&sanitize_terminal_text(&change.to)),
        forms: [(MOVED_NAMES, true), (1, true), (1, false)]
            .map(|form| workspace_rows(change, confirmation, form, locale))
            .into(),
        confirm: locale.workspace_move_confirm(),
        tone: ActionTone::Ordinary,
    }
}

/// What a Workspace's change always does, then its box while something can go along, and beneath it
/// what going along means and, where `stays`, what stays; each sentence with at most `shown` names.
fn workspace_rows<'a>(
    change: &'a WorkspaceMove,
    confirmation: &MoveConfirmation,
    (shown, stays): (usize, bool),
    locale: Locale,
) -> Vec<DialogRow<'a>> {
    let mut rows = vec![
        DialogRow::Target(change.workspace.as_str().into()),
        DialogRow::Blank,
        DialogRow::Prose(locale.workspace_move_new_terminals().into()),
    ];
    let pages = &change.pages;
    let (idle, going, staying) = match &change.terminals {
        MovedTerminals::Reading | MovedTerminals::Untold => {
            (None, Some(locale.workspace_move_untold().to_owned()), None)
        }
        MovedTerminals::Told {
            idle,
            running,
            unknown,
        } => (
            Some(idle.len()),
            (!idle.is_empty()).then(|| locale.workspace_move_terminals(idle, shown)),
            Some([
                (!running.is_empty()).then(|| locale.workspace_move_running(running, shown)),
                (!unknown.is_empty()).then(|| locale.workspace_move_unknown(unknown, shown)),
            ]),
        ),
    };
    if confirmation.boxed() {
        rows.push(DialogRow::Blank);
        rows.push(DialogRow::Choice(Box::new(ChoiceBox {
            label: locale.workspace_move_along(idle, pages.len()).into(),
            ticked: confirmation.along,
            focused: confirmation.focus == ConfirmationControl::Choice,
            offered: true,
            target: HitTarget::MachineMove {
                token: confirmation.token,
                control: ConfirmationControl::Choice,
            },
        })));
    }
    let loads = (!pages.is_empty()).then(|| locale.workspace_move_pages(pages, shown));
    rows.extend(
        going
            .into_iter()
            .chain(loads)
            .chain(staying.filter(|_| stays).into_iter().flatten().flatten())
            .map(|text| DialogRow::Whole {
                text: text.into(),
                role: Role::TextSecondary,
                widen: false,
            }),
    );
    if change.terminals == MovedTerminals::Reading {
        rows.push(DialogRow::Status(
            locale.workspace_move_reading().into(),
            Role::StatusPending,
        ));
    }
    rows
}
